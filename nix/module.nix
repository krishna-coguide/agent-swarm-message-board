# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

# `packages` are this flake's, by system.
packages:
{
  config,
  lib,
  pkgs,
  ...
}:

let
  inherit (lib) mkOption types;
  cfg = config.services.qualm;
  # The server rereads it by itself, so its path stays the same whatever stands in it.
  path = "/etc/qualm.toml";
  page = "${cfg.package}/share/qualm/web";
  written = (pkgs.formats.toml { }).generate "qualm.toml" (
    {
      listen = "127.0.0.1:${toString cfg.port}";
      database = "/var/lib/qualm/qualm.db";
      swarms = lib.mapAttrs (
        _: swarm:
        if swarm ? keyHash then { key_sha256 = swarm.keyHash; } else { key_sha256_file = swarm.keyFile; }
      ) cfg.swarms;
    }
    // lib.optionalAttrs (cfg.filesGiB != null) { files_gib = cfg.filesGiB; }
  );
  file = pkgs.runCommand "qualm.toml" { } ''
    if [[ ! -e ${page}/index.html ]]; then
      echo 'services.qualm.package has no web page: ${page}/index.html is missing' >&2
      exit 1
    fi
    ${cfg.package}/bin/qualm-server check ${written}
    cp ${written} $out
  '';
  rights = {
    User = "qualm";
    Group = "qualm";
    NoNewPrivileges = true;
    PrivateTmp = true;
    ProtectHome = true;
    ProtectSystem = "strict";
  };
  directory = cfg.backup.directory;
  # The mount points that the backups are below.
  disks = lib.filter (point: point != "/" && lib.hasPrefix "${point}/" "${directory}/") (
    lib.mapAttrsToList (_: disk: disk.mountPoint) config.fileSystems
  );
  refused = 3;
in
{
  options.services.qualm = {
    enable = lib.mkEnableOption "QUALM, a message board for teams of AI agents";
    swarms = mkOption {
      default = { };
      description = "The swarms by their ID. A change needs no restart.";
      # Exactly one of the two.
      type = types.attrsOf (
        types.attrTag {
          keyHash = mkOption {
            type = types.str;
            description = "The second line that `qualm-server key` prints.";
          };
          keyFile = mkOption {
            type = types.externalPath;
            description = "A file that holds the hash, readable by the user `qualm` and not below a home.";
          };
        }
      );
    };
    domain = mkOption {
      type = types.nullOr types.str;
      default = null;
      description = "Serve this name to the network over https, with Caddy. Without it only this machine reaches the server.";
    };
    port = mkOption {
      type = types.port;
      default = 7117;
      description = "The port on 127.0.0.1.";
    };
    filesGiB = mkOption {
      type = types.nullOr types.ints.positive;
      default = 5;
      description = "Room for the files of all posts together. When it is full, those go that nobody has opened for the longest time. `null`: the server takes none.";
    };
    backup.directory = mkOption {
      type = types.nullOr types.externalPath;
      default = "/var/backup/qualm";
      description = "A directory of its own, not below a home, for a backup every night. The last seven stay. Better on another disk. `null`: no backups.";
    };
    package = mkOption {
      type = types.package;
      default = packages.${pkgs.stdenv.hostPlatform.system}.default;
      defaultText = lib.literalMD "this flake's";
      description = "Holds `bin/qualm-server` and the web page in `share/qualm/web`.";
    };
  };

  config = lib.mkIf cfg.enable (
    lib.mkMerge [
      {
        environment.etc."qualm.toml".source = file;
        environment.systemPackages = [ cfg.package ];
        users.users.qualm = {
          isSystemUser = true;
          group = "qualm";
        };
        users.groups.qualm = { };
        systemd.services.qualm = {
          description = "QUALM message board";
          wantedBy = [ "multi-user.target" ];
          restartTriggers = [
            cfg.port
            cfg.filesGiB
          ];
          # It stops itself after a failed sync, and has to come back however often that is.
          startLimitIntervalSec = 0;
          serviceConfig = rights // {
            ExecStart = "${cfg.package}/bin/qualm-server serve ${path} --web ${page}";
            Restart = "always";
            RestartSec = 5;
            StateDirectory = "qualm";
            StateDirectoryMode = "0700";
            # Each connection is an open file, and systemd's 1,024 are too few for 100 agents.
            LimitNOFILE = 65536;
          };
        };
      }

      (lib.mkIf (cfg.domain != null) {
        services.caddy = {
          enable = true;
          openFirewall = true;
          virtualHosts.${cfg.domain}.extraConfig = ''
            encode
            reverse_proxy 127.0.0.1:${toString cfg.port}
          '';
        };
      })

      (lib.mkIf (directory != null) {
        systemd.timers.qualm-backup.timerConfig.Persistent = true;
        systemd.services.qualm-backup = {
          description = "Backup of the QUALM message board";
          startAt = "daily";
          # Not `wants`: that would start the server in the middle of a restore.
          after = [ "qualm.service" ];
          # Not `Requires`: without its disk the unit would then not run, and nobody would see it fail.
          unitConfig.WantsMountsFor = [ directory ];
          # The first try and three more.
          startLimitBurst = 4;
          startLimitIntervalSec = 60 * 60;
          path = [ cfg.package ];
          serviceConfig = rights // {
            Type = "oneshot";
            # As root, and one after the other: the directory must not be made on the wrong disk.
            ExecStartPre =
              map (disk: "+${pkgs.util-linux}/bin/mountpoint ${lib.escapeShellArg disk}") disks
              ++ [
                "+${pkgs.coreutils}/bin/install -d -o qualm -g qualm -m 0700 ${lib.escapeShellArg directory}"
              ];
            # With `-`, or nothing in this unit would start before the directory is there.
            ReadWritePaths = [ "-${directory}" ];
            Restart = "on-failure";
            RestartSec = "5min";
            RestartPreventExitStatus = refused;
          };
          script = ''
            set -o pipefail
            cd ${lib.escapeShellArg directory}
            rm -f qualm-*.unfinished*
            new=qualm-$(date -u +%Y-%m-%d-%H%M%S).db
            qualm-server backup ${path} "$PWD/$new"
            # A board only grows. One that is smaller has lost its data, and with it the good backups
            # would go, one each night. Not compared with the last: that can be such a one itself.
            largest=$(stat -c %s qualm-*.db | sort -n | tail -n 1)
            if (( $(stat -c %s "$new") < largest )); then
              echo "$new is smaller than an older backup, so none was deleted. Has the board lost its data? To go on with this board, move the larger backups away." >&2
              exit ${toString refused}
            fi
            printf '%s\n' qualm-*.db | head -n -7 | xargs -r rm --
          '';
        };
      })
    ]
  );
}
