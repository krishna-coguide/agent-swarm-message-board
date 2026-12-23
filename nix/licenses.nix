# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

# The license texts of what is inside the two programs and the page, from the very sources they are
# built from. Of `server` only its sources are used, which are those of both programs.
{
  pkgs,
  toolchain,
  server,
  page,
}:

let
  target = pkgs.pkgsStatic.stdenv.hostPlatform.rust.rustcTarget;
  ofPage = page.overrideAttrs (old: {
    name = "qualm-web-licenses";
    # The maps name every module that ended up in the page, those of the worker too.
    buildPhase = old.buildPhase + ''
      node node_modules/vite/bin/vite.js build --configLoader native --sourcemap
    '';
    installPhase = ''
      {
        cat dist/assets/*.map | grep -oE '"[^" \\]*/node_modules/(@[^/"]+/)?[^/"]+' | sed 's,.*/node_modules/,,'
        # Both put a few lines of their own into what they build, and no map names those.
        printf 'rolldown\nvite\n'
      } | sort -u >names
      while read -r name; do
        echo "==== $name $(node -p "require('./node_modules/$name/package.json').version")"
        cat node_modules/"$name"/[Ll][Ii][Cc][Ee][Nn][SsCc][Ee]*
        echo
      done <names >$out
      for font in src/look/*.woff2; do
        font=''${font%.woff2}
        [[ -e ''${font%-italic}-license.txt ]] || { echo "$font has no license beside it" >&2; exit 1; }
      done
      for text in src/look/*-license.txt; do
        echo "==== the font $(basename "$text" -license.txt)"
        cat "$text"
      done >>$out
    '';
  });
in
pkgs.stdenvNoCC.mkDerivation {
  name = "qualm-licenses";
  inherit (server) src cargoDeps;
  nativeBuildInputs = [
    toolchain
    pkgs.rustPlatform.cargoSetupHook
  ];
  buildPhase = ''
    # What only builds the programs is not in them.
    cargo tree --locked --offline --target ${target} --edges normal,no-proc-macro --prefix none \
      --package qualm-server --package qualm-cli --format '{p}|{l}|{r}' |
      sed 's/ (\*)$//' | sort -u | grep -Ev '^(qualm-|$)' >listed
    while IFS='|' read -r crate license address; do
      read -r name version place <<<"$crate"
      echo "==== $name ''${version#v}"
      place=''${place:-$NIX_BUILD_TOP/cargo-vendor-dir/$name-''${version#v}}
      place=''${place#(}
      place=''${place%)}
      [[ -d $place ]] || { echo "no directory $place" >&2; exit 1; }
      # Further down there can be foreign code with a license of its own. A library that is part of a
      # larger project has its license at the top of that.
      depth=9
      until texts=$(find -L "$place" -maxdepth $depth -type f -iregex '.*/\(un\)?\(licen[sc]e\|copying\|copyright\|notice\|authors\).*' | sort | grep .); do
        [[ $place == "$PWD"/libs/* ]] || break
        place=$(dirname "$place")
        depth=1
      done
      if [[ -z $texts ]]; then
        case $name in
          aristo | genawaiter | genawaiter-macro | pack1 | simsimd) ;;
          *) echo "no license in the package of $name" >&2; exit 1 ;;
        esac
        echo "$license. Its package has no text of the license. That of MIT stands in this file, that of Apache in ../Apache-2.0.txt."
        echo "$address"
        grep '^authors' "$place/Cargo.toml" || true
      fi
      # Where one may choose, the short one, and not the text of Apache a hundred times.
      if [[ $license == *' OR '* || $license == */* ]] && grep -qvi apache <<<"$texts"; then
        texts=$(grep -vi apache <<<"$texts")
      fi
      for text in $texts; do
        cat "$text"
        echo
      done
    done <listed >libraries
  '';
  installPhase = ''
    mkdir $out
    mv libraries $out/libraries.txt
    cp ${ofPage} $out/page.txt
    cp ${toolchain}/share/doc/rust/COPYRIGHT-library.html $out/rust-library.html
    tar xOf ${pkgs.pkgsStatic.musl.src} --wildcards '*/COPYRIGHT' >$out/musl.txt
  '';
}
