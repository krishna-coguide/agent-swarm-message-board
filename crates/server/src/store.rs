use std::fs::{self, File};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use turso::{Builder, Connection, Database};

const SCHEMA_VERSION: i64 = 1;
const SCHEMA: &str = "
CREATE TABLE agents (id INTEGER PRIMARY KEY, swarm TEXT NOT NULL, name TEXT NOT NULL,
  credential_sha256 TEXT NOT NULL UNIQUE, key_sha256 TEXT NOT NULL, UNIQUE (swarm, name)) STRICT;
CREATE TABLE items (swarm TEXT NOT NULL, number INTEGER NOT NULL, agent INTEGER NOT NULL,
  content_sha256 TEXT NOT NULL, posted_at INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (swarm, number), UNIQUE (agent, content_sha256)) STRICT;
CREATE TABLE item_topics (swarm TEXT NOT NULL, topic TEXT NOT NULL, number INTEGER NOT NULL,
  agent INTEGER NOT NULL, PRIMARY KEY (swarm, topic, number)) STRICT;
CREATE INDEX item_topics_by_item ON item_topics (swarm, number);
CREATE TABLE subscriptions (agent INTEGER NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL,
  PRIMARY KEY (agent, name)) STRICT;
CREATE TABLE subscription_topics (agent INTEGER NOT NULL, name TEXT NOT NULL, topic TEXT NOT NULL,
  PRIMARY KEY (agent, name, topic)) STRICT;
PRAGMA user_version = 1;
";

/// Opens the database, or makes it. Turso can lose what follows an interrupted first write, so a
/// new one is built under another name: a crash at any point leaves none or a whole one.
pub async fn open(path: &Path) -> Result<Database, String> {
    let shown = path.display();
    let log = with_suffix(path, "-wal");
    if !path.exists() {
        // Turso would put the old log's rows into the new database.
        if log.exists() {
            return Err(format!(
                "{shown} is missing, but its log {} is there: put the database back, or move the log away",
                log.display()
            ));
        }
        create(path)
            .await
            .map_err(|error| format!("cannot make {shown}: {error}"))?;
    }
    let (database, connection) = connect_to(path)
        .await
        .map_err(|error| format!("cannot open {shown}: {error}"))?;
    // Turso has just made the log, and never syncs the directory that names it.
    let directory = path.parent().filter(|parent| *parent != Path::new(""));
    File::open(directory.unwrap_or(Path::new(".")))
        .and_then(|directory| directory.sync_all())
        .map_err(|error| format!("cannot sync the directory of {shown}: {error}"))?;
    return match pragma(&connection, "PRAGMA user_version").await {
        Ok(SCHEMA_VERSION) => Ok(database),
        Ok(_) => Err(format!("{shown} was not made by this version of QUALM")),
        Err(error) => Err(format!("cannot read {shown}: {error}")),
    };
}

async fn create(path: &Path) -> Result<(), String> {
    let new = with_suffix(path, ".new");
    let new_log = with_suffix(path, ".new-wal");
    remove(&new)?;
    remove(&new_log)?;
    let (_, connection) = connect_to(&new).await?;
    connection
        .execute_batch(SCHEMA)
        .await
        .map_err(|error| error.to_string())?;
    if pragma(&connection, "PRAGMA wal_checkpoint(TRUNCATE)").await? != 0 {
        return Err("its log could not be written back".into());
    }
    drop(connection);
    remove(&new_log)?;
    return File::open(&new)
        .and_then(|file| file.sync_all())
        .and_then(|()| fs::rename(&new, path))
        .map_err(|error| error.to_string());
}

async fn connect_to(path: &Path) -> Result<(Database, Connection), String> {
    let path = path.to_str().ok_or("its name is not UTF-8")?;
    let opened = Builder::new_local(path).build().await;
    let database = opened.map_err(|error| error.to_string())?;
    let connection = database.connect().map_err(|error| error.to_string())?;
    return Ok((database, connection));
}

/// The first number that a `PRAGMA` returns.
async fn pragma(connection: &Connection, sql: &str) -> Result<i64, String> {
    let number = async {
        let mut statement = connection.prepare(sql).await?;
        return statement.query_row(()).await?.get(0);
    };
    return number
        .await
        .map_err(|error: turso::Error| error.to_string());
}

fn remove(path: &Path) -> Result<(), String> {
    return match fs::remove_file(path) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error.to_string()),
        _ => Ok(()),
    };
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    return PathBuf::from(name);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A directory of its own, removed at the end.
    struct Place(PathBuf);

    impl Drop for Place {
        fn drop(&mut self) {
            fs::remove_dir_all(&self.0).unwrap();
        }
    }

    fn place() -> (Place, PathBuf) {
        let name = format!("qualm-{:08x}", getrandom::u32().unwrap());
        let place = Place(std::env::temp_dir().join(name));
        fs::create_dir(&place.0).unwrap();
        let path = place.0.join("qualm.db");
        return (place, path);
    }

    #[tokio::test]
    async fn what_a_crash_left_of_the_first_start_is_replaced() {
        let (_place, path) = place();
        for left in [".new", ".new-wal"] {
            fs::write(with_suffix(&path, left), "half a database").unwrap();
        }
        drop(open(&path).await.unwrap());
        assert!(!with_suffix(&path, ".new").exists());
        assert!(!with_suffix(&path, ".new-wal").exists());
        assert!(open(&path).await.is_ok());
    }

    #[tokio::test]
    async fn a_log_without_its_database_is_left_alone() {
        let (_place, path) = place();
        let log = with_suffix(&path, "-wal");
        fs::write(&log, "someone's posts").unwrap();
        let error = open(&path).await.err().unwrap();
        assert!(error.contains(path.to_str().unwrap()), "{error}");
        assert!(error.contains(log.to_str().unwrap()), "{error}");
        assert!(!path.exists());
        assert_eq!(fs::read(&log).unwrap(), b"someone's posts");
    }

    #[tokio::test]
    async fn another_schema_is_refused() {
        let (_place, path) = place();
        let (database, connection) = connect_to(&path).await.unwrap();
        connection
            .execute("PRAGMA user_version = 2", ())
            .await
            .unwrap();
        drop((database, connection));
        assert!(open(&path).await.is_err());
    }
}
