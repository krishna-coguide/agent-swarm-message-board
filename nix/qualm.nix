# The programs, built from libs/ and the lock file, and the web page. `frontend` is the nixpkgs that
# the shell has its Bun and Node from.
{ pkgs, frontend }:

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
  pageModules = frontend.stdenvNoCC.mkDerivation {
    # Both that the hash below depends on stand in the name. Otherwise Nix would go on taking the old
    # modules from its store, and only machines without them would fail.
    name = "qualm-web-modules-${frontend.bun.version}-${
      lib.substring 0 8 (builtins.hashFile "sha256" ../web/bun.lock)
    }";
    src = lib.fileset.toSource {
      root = ../web;
      fileset = lib.fileset.unions [
        ../web/package.json
        ../web/bun.lock
      ];
    };
    nativeBuildInputs = [ frontend.bun ];
    # For both systems, so that one hash is enough.
    buildPhase = ''
      export HOME=$TMPDIR
      bun install --frozen-lockfile --ignore-scripts --cpu=x64 --cpu=arm64 --os=linux
    '';
    installPhase = "mkdir $out && mv node_modules $out";
    dontFixup = true;
    outputHashMode = "recursive";
    # Changes with web/bun.lock, and can with Bun. `nix build .#page` then says the new one.
    outputHash = "sha256-Dlj7s3wThklJW6cAiV1p/czS01RZHyeW5Wm6OxA4o1g=";
  };
in
rec {
  cli = build "qualm-cli" "qualm";
  server = build "qualm-server" "qualm-server";
  page = frontend.stdenvNoCC.mkDerivation {
    name = "qualm-web";
    src = lib.fileset.toSource {
      root = ../.;
      fileset = lib.fileset.unions [
        (lib.fileset.difference ../web ../web/tests)
        # The page has its limits from there.
        ../crates/wire/examples.json
      ];
    };
    nativeBuildInputs = [ frontend.nodejs_24 ];
    # The loader `native` writes nothing beside the modules, which are read-only.
    buildPhase = ''
      cd web
      ln -s ${pageModules}/node_modules node_modules
      node node_modules/vite/bin/vite.js build --configLoader native
    '';
    installPhase = "mkdir -p $out/share/qualm && mv dist $out/share/qualm/web";
  };
  default = pkgs.symlinkJoin {
    name = "qualm-all";
    paths = [
      cli
      server
      page
    ];
    # The server looks for the page beside itself, and a link would lead it out of here.
    postBuild = "cp --remove-destination ${server}/bin/qualm-server $out/bin";
    meta.mainProgram = "qualm";
  };
}
