# The programs, built from libs/ and the lock file.
pkgs:

let
  inherit (pkgs) lib;
  # The compiler that check.sh runs with, not the older one of nixpkgs.
  toolchain = pkgs.rust-bin.stable.latest.minimal;
  rustPlatform = pkgs.makeRustPlatform {
    cargo = toolchain;
    rustc = toolchain;
  };
  build =
    crate: program:
    rustPlatform.buildRustPackage {
      pname = program;
      inherit ((lib.importTOML ../Cargo.toml).workspace.package) version;
      src = lib.fileset.toSource {
        root = ../.;
        fileset = lib.fileset.unions [
          ../Cargo.toml
          ../Cargo.lock
          ../crates
          (lib.fileset.maybeMissing ../libs)
        ];
      };
      cargoLock.lockFile = ../Cargo.lock;
      cargoBuildFlags = [ "--package=${crate}" ];
      # Nix leaves submodules out without a word.
      prePatch = ''
        if [[ ! -e libs/serde/Cargo.toml ]]; then
          echo 'libs/ is empty. Add ?submodules=1 to the address. With github: that does not help, use git+https:' >&2
          exit 1
        fi
      '';
      # check.sh runs the tests. Here they would run again on the machine of everybody who installs.
      doCheck = false;
      meta.mainProgram = program;
    };
in
rec {
  cli = build "qualm-cli" "qualm";
  server = build "qualm-server" "qualm-server";
  default = pkgs.symlinkJoin {
    name = "qualm-all";
    paths = [
      cli
      server
    ];
    meta.mainProgram = "qualm";
  };
}
