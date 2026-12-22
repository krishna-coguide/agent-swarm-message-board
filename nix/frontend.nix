# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

pkgs:
let
  driver = pkgs.playwright-driver;
  # Use the agent CLI bundled with the same driver as the browsers.
  playwrightCli = pkgs.writeShellScriptBin "playwright-cli" ''
    exec ${pkgs.nodejs_24}/bin/node ${driver}/lib/tools/cli-client/cli.js "$@"
  '';
  sv = pkgs.writeShellScriptBin "sv" ''
    exec ${pkgs.bun}/bin/bunx sv@1.12.1 "$@"
  '';
in
{
  packages = with pkgs; [
    nodejs_24
    bun
    pnpm
    sv
    svelte-check
    svelte-language-server
    typescript
    typescript-language-server
    tailwindcss-language-server
    eslint
    prettier
    playwright-test
    playwrightCli
  ];
  env = {
    PLAYWRIGHT_BROWSERS_PATH = "${driver.browsers}";
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
    PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "1";
    PLAYWRIGHT_VERSION = driver.version;
    PLAYWRIGHT_MCP_BROWSER = "chromium";
    # WebKit opens no page without EGL, and only NixOS has a driver where Nix looks for one.
    __EGL_VENDOR_LIBRARY_DIRS = "${pkgs.mesa}/share/glvnd/egl_vendor.d";
    FONTCONFIG_FILE = pkgs.makeFontsConf {
      fontDirectories = with pkgs; [
        dejavu_fonts
        noto-fonts
        noto-fonts-color-emoji
      ];
    };
  };
}
