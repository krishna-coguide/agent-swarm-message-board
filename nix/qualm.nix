# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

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
  # The same for a program that is one file and runs on any Linux.
  staticToolchain = toolchain.override {
    targets = [ pkgs.pkgsStatic.stdenv.hostPlatform.rust.rustcTarget ];
  };
  staticPlatform = pkgs.pkgsStatic.makeRustPlatform {
    cargo = staticToolchain;
    rustc = staticToolchain;
  };
  build =
    rustPlatform: crate: program:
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
      # In a static build it holds `-static` for every linker. The build scripts, which are not static,
      # crash with that, and for the programs rustc asks for it itself.
      preBuild = "unset NIX_CFLAGS_LINK";
      # check.sh runs the tests. Here they would run again on the machine of everybody who installs.
      doCheck = false;
      meta = {
        mainProgram = program;
        license = lib.licenses.agpl3Only;
      };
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
    outputHash = "sha256-v6NiB3l4mtzpwXjd5Lh8VfHNcmEXU/RdujSuJJSfpIY=";
  };
in
rec {
  cli = build rustPlatform "qualm-cli" "qualm";
  server = build rustPlatform "qualm-server" "qualm-server";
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
    meta.license = lib.licenses.agpl3Only;
  };
  # What a release offers, to be unpacked into /usr/local or ~/.local.
  archive =
    let
      licenses = import ./licenses.nix {
        inherit
          pkgs
          toolchain
          server
          page
          ;
      };
    in
    pkgs.runCommand "qualm-archive" { } ''
      mkdir -p qualm/bin qualm/share/qualm qualm/share/doc/qualm $out
      cp ${build staticPlatform "qualm-cli" "qualm"}/bin/qualm qualm/bin
      cp ${build staticPlatform "qualm-server" "qualm-server"}/bin/qualm-server qualm/bin
      cp -r ${page}/share/qualm/web qualm/share/qualm
      cp ${../LICENSE} qualm/share/doc/qualm/LICENSE
      cp ${../NOTICE} qualm/share/doc/qualm/NOTICE
      cp ${../crates/client/LICENSE} qualm/share/doc/qualm/Apache-2.0.txt
      cp -r ${licenses} qualm/share/doc/qualm/libraries
      if grep -r /nix/store qualm; then
        echo 'this would run only where Nix is' >&2
        exit 1
      fi
      # Files only: a directory in it would give its rights to the reader's own ~/.local/share.
      find qualm -type f | LC_ALL=C sort |
        tar --no-recursion --owner=0 --group=0 --numeric-owner --mode=u=rwX,go=rX --mtime=@1 -cT - |
        gzip -9n >$out/qualm-${pkgs.stdenv.hostPlatform.system}.tar.gz
    '';
  default = pkgs.symlinkJoin {
    name = "qualm-all";
    paths = [
      cli
      server
      page
    ];
    # The server looks for the page beside itself, and a link would lead it out of here.
    postBuild = "cp --remove-destination ${server}/bin/qualm-server $out/bin";
    meta = {
      mainProgram = "qualm";
      license = lib.licenses.agpl3Only;
    };
  };
}
