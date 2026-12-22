# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

{
  description = "QUALM, a message board for teams of AI agents";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";
    web.url = "github:NixOS/nixpkgs/nixos-unstable";
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      rust-overlay,
      web,
      ...
    }:
    let
      eachSystem = nixpkgs.lib.genAttrs [
        "x86_64-linux"
        "aarch64-linux"
      ];
      pkgsFor =
        system:
        import nixpkgs {
          inherit system;
          overlays = [ rust-overlay.overlays.default ];
        };
    in
    {
      packages = eachSystem (
        system:
        import ./nix/qualm.nix {
          pkgs = pkgsFor system;
          frontend = web.legacyPackages.${system};
        }
      );
      nixosModules.default = import ./nix/module.nix self.packages;
      checks = eachSystem (system: {
        module = import ./nix/test.nix {
          pkgs = pkgsFor system;
          module = self.nixosModules.default;
          inherit (self.packages.${system}) cli;
        };
      });
      devShells = eachSystem (
        system:
        let
          pkgs = pkgsFor system;
          rust =
            toolchain:
            toolchain.minimal.override {
              extensions = [
                "clippy"
                "rustfmt"
                "rust-src"
                "rust-analyzer"
              ];
            };
          stable = rust pkgs.rust-bin.stable.latest;
          nightly = pkgs.rust-bin.selectLatestNightlyWith rust;
          arch = if system == "x86_64-linux" then "x64" else "arm64";

          # Keep the last working release available during updates and offline.
          toolsUpdate = pkgs.writeShellApplication {
            name = "tools-update";
            runtimeInputs = with pkgs; [
              coreutils
              curl
              gnugrep
              gnutar
              gzip
              util-linux
            ];
            text = ''
              mkdir -p "$TOOLS_DIR"
              cd "$TOOLS_DIR"
              exec 9>.update.lock
              flock 9
              url=https://github.com/PrimeIntellect-ai/prime-agent/releases
              latest=$(curl -fsSI --max-time 5 -o /dev/null -w '%{redirect_url}' "$url/latest")
              tag=''${latest##*/}
              [[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
              [[ ! -x prime-agent/prime-agent || $(readlink prime-agent) != "$tag" ]] || exit 0
              asset="prime-agent-''${tag#v}-linux-${arch}.tar.gz"
              tmp=$(mktemp -d ./update.XXXXXXXX)
              trap 'rm -rf "$tmp"' EXIT
              (
                cd "$tmp"
                curl -fsSL --max-time 300 -O "$url/download/$tag/$asset"
                curl -fsSL --max-time 15 "$url/download/$tag/SHA256SUMS" | grep -F "  $asset" | sha256sum -c -
                mkdir release
                tar xzf "$asset" -C release
                test -x release/prime-agent
              )
              if [[ ! -d $tag ]]; then mv "$tmp/release" "$tag"; fi
              ln -s "$tag" "$tmp/current"
              mv -Tf "$tmp/current" prime-agent
            '';
          };

          prime = pkgs.writeShellApplication {
            name = "prime";
            runtimeInputs = [
              toolsUpdate
              pkgs.awscli2
              pkgs.coreutils
            ];
            text = ''
              bin=$TOOLS_DIR/prime-agent/prime-agent
              [[ -x $bin ]] || tools-update

              # Bridge aws login to Bedrock without storing session credentials.
              if [[ -z ''${AWS_ACCESS_KEY_ID:-}''${AWS_BEARER_TOKEN_BEDROCK:-} ]]; then
                profile=''${AWS_PROFILE:-default}
                if aws configure get login_session --profile "$profile" >/dev/null 2>&1; then
                  real_config=''${AWS_CONFIG_FILE:-$HOME/.aws/config}
                  region=$(aws configure get region --profile "$profile" || true)
                  section="profile $profile"
                  [[ $profile == default ]] && section=default
                  config=$(mktemp "''${XDG_RUNTIME_DIR:-/tmp}/prime-aws.XXXXXXXX")
                  trap 'rm -f "$config"' EXIT
                  {
                    echo "[$section]"
                    printf 'credential_process = env AWS_CONFIG_FILE=%q %q configure export-credentials --profile %q --format process\n' \
                      "$real_config" "${pkgs.awscli2}/bin/aws" "$profile"
                    if [[ -n $region ]]; then echo "region = $region"; fi
                  } >"$config"
                  AWS_CONFIG_FILE=$config "$bin" "$@"
                  exit 0
                fi
              fi
              exec "$bin" "$@"
            '';
          };

          frontend = import ./nix/frontend.nix web.legacyPackages.${system};
          shell =
            toolchain:
            pkgs.mkShell {
              packages =
                with pkgs;
                frontend.packages
                ++ [
                  (callPackage ./nix/firecrawl.nix { })
                  toolchain
                  cargo-audit
                  cargo-watch
                  gdb
                  toolsUpdate
                  prime
                  awscli2
                  ssm-session-manager-plugin
                  gh
                  bashInteractive
                  coreutils
                  git
                  ripgrep
                  fd
                  jq
                  curl
                  gnugrep
                  gnused
                  gawk
                  findutils
                  which
                  util-linux
                  unzip
                  zip
                  zsh
                  nixfmt
                ];
              nativeBuildInputs = with pkgs; [
                pkg-config
                cmake
              ];
              buildInputs = [ pkgs.openssl ];
              env = frontend.env // {
                RUST_SRC_PATH = "${toolchain}/lib/rustlib/src/rust/library";
                GH_NO_UPDATE_NOTIFIER = "1";
                GH_PROMPT_DISABLED = "1";
                GH_PAGER = "cat";
              };
              shellHook = ''
                export TOOLS_DIR="''${XDG_DATA_HOME:-$HOME/.local/share}/agent-swarm-message-board/tools"
                if [[ -z ''${FIRECRAWL_API_URL:-} ]]; then
                  export FIRECRAWL_API_URL="$(git config --local --get firecrawl.apiUrl 2>/dev/null || echo http://127.0.0.1:3002)"
                fi
                if [[ -z ''${CI:-} ]]; then
                  tools-update || echo 'Prime Agent update unavailable; keeping local version if installed.' >&2
                fi
                echo "Agent Swarm Message Board: $(rustc --version); run 'prime' to start Prime Agent"
              '';
            };
        in
        {
          default = shell stable;
          stable = shell stable;
          nightly = shell nightly;
        }
      );
    };
}
