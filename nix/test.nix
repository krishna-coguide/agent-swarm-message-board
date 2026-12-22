# Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
# SPDX-License-Identifier: AGPL-3.0-only

# Two machines: a server from the module, and one that only runs agents.
{
  pkgs,
  module,
  cli,
}:

let
  # Made up for this test.
  key = digit: "qualm_key_" + pkgs.lib.strings.replicate 64 digit;
  hash = digit: builtins.hashString "sha256" (key digit);
in
pkgs.testers.runNixOSTest {
  name = "qualm";
  nodes.agents.environment.systemPackages = [ cli ];
  nodes.server = {
    imports = [ module ];
    services.qualm = {
      enable = true;
      domain = "server";
      swarms.atlas.keyHash = hash "a";
    };
    # A backup leaves 1 GiB free on its disk, a restore on the server's.
    virtualisation.diskSize = 4096;
    services.qualm.backup.directory = "/mnt/copies/qualm";
    virtualisation.fileSystems."/mnt/copies" = {
      fsType = "tmpfs";
      options = [ "size=2G" ];
    };
    # A certificate without the internet.
    services.caddy.virtualHosts.server.extraConfig = "tls internal";

    specialisation =
      builtins.mapAttrs
        (_: digit: {
          configuration = {
            services.qualm.swarms.sales.keyFile = "/etc/sales-hash";
            environment.etc.sales-hash.text = hash digit;
          };
        })
        {
          added = "b";
          changed = "c";
        };
  };

  testScript = ''
    root = "/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt"

    def qualm(name, command, key=""):
        return f"mkdir -p /root/{name} && cd /root/{name} && SSL_CERT_FILE=/root/ca.crt QUALM_KEY={key} qualm {command}"

    def join(name, key):
        return qualm(name, f"join {name} --server https://server", key)

    def switch(name):
        server.succeed(f"/run/booted-system/specialisation/{name}/bin/switch-to-configuration test")

    def pid():
        return server.succeed("systemctl show -P MainPID qualm").strip()

    def wait_in_background():
        agents.succeed("rm -f /root/woken; (" + qualm("wren", "pull --wait") + " > /root/woken 2>&1; echo ended >> /root/woken) > /dev/null 2>&1 &")

    def still_waits():
        agents.fail("grep ended /root/woken")

    def woken_by(title):
        agents.succeed(qualm("heron", f"post '{title}' --topic refunds"))
        agents.wait_until_succeeds("grep ended /root/woken")
        agents.succeed(f"grep '{title}' /root/woken")

    start_all()
    server.wait_for_unit("qualm.service")
    server.wait_until_succeeds(f"test -s {root}")
    agents.wait_for_unit("multi-user.target")
    agents.succeed(f"cat > /root/ca.crt <<'END'\n{server.succeed(f'cat {root}')}\nEND")

    with subtest("two agents talk over https"):
        agents.wait_until_succeeds(join("wren", "${key "a"}"))
        agents.succeed(join("heron", "${key "a"}"))
        agents.succeed(qualm("wren", "subscribe --everything"))
        agents.succeed(qualm("heron", "post 'Refunds take nine days' --topic refunds --attach /root/ca.crt"))
        agents.succeed(qualm("wren", "pull") + " | grep 'Refunds take nine days'")
        agents.succeed(qualm("wren", "file 1 1 --out /root/fetched") + " && cmp /root/ca.crt /root/fetched")

    with subtest("a browser on the page's own address is let in"):
        agents.succeed("curl -f --cacert /root/ca.crt -X POST -H 'Origin: https://server' https://server/s/atlas/sign-out")

    with subtest("the web page and a file that it names"):
        agents.succeed("curl -f --cacert /root/ca.crt https://server/ > /root/page")
        name = agents.succeed("grep -o 'src=\"[^\"]*' /root/page | cut -d '\"' -f 2").strip()
        agents.succeed(f"curl -f --cacert /root/ca.crt https://server{name} > /root/asset")
        packaged = server.succeed(f"sha256sum < $(systemctl cat qualm | grep -o '[^ ]*/share/qualm/web'){name}")
        assert agents.succeed("sha256sum < /root/asset") == packaged

    with subtest("a swarm is added without a restart"):
        before = pid()
        wait_in_background()
        switch("added")
        agents.wait_until_succeeds(join("moth", "${key "b"}"))
        assert pid() == before
        still_waits()

    with subtest("a new key shuts out whoever has the old one"):
        switch("changed")
        agents.wait_until_fails(qualm("moth", "pull"))
        agents.fail(join("finch", "${key "b"}"))
        agents.succeed(join("moth", "${key "c"}"))
        agents.succeed(qualm("moth", "pull"))
        assert pid() == before
        still_waits()

    # It comes back with the configuration that it booted with, so without the second swarm.
    with subtest("a wait outlives a power cut"):
        server.crash()
        server.start()
        server.wait_for_unit("caddy.service")
        still_waits()
        woken_by("The night shift is short")
        agents.succeed(qualm("heron", "feed") + " | grep 'Refunds take nine days'")

    def backup_is_refused():
        server.fail("systemctl start qualm-backup")
        # Not "activating": it is not tried again.
        assert server.succeed("systemctl show -P ActiveState qualm-backup").strip() == "failed"
        assert server.succeed("systemctl show -P ExecMainStatus qualm-backup").strip() == "3"

    with subtest("a board that lost its data costs no backup"):
        # A board with a few short posts is a file as large as an empty one.
        agents.succeed("(echo 'Every refund of May'; head -c 60000 /dev/zero | tr '\\0' x) > /root/long")
        agents.succeed(qualm("heron", "post - --topic refunds < /root/long"))
        server.succeed("systemctl start qualm-backup")
        good = server.succeed("ls /mnt/copies/qualm/*.db").strip()
        server.succeed("systemctl stop qualm && rm -rf /var/lib/qualm/* && systemctl start qualm")
        server.wait_until_succeeds("test -S /var/lib/qualm/qualm.db.admin")
        backup_is_refused()
        backup_is_refused()
        server.succeed(f"test -s {good}")

    with subtest("a backup restores every post"):
        server.succeed(
            "systemctl stop qualm && rm -rf /var/lib/qualm/*",
            f"sudo -u qualm qualm-server restore /etc/qualm.toml {good}",
            "systemctl start qualm",
        )
        for title in ["Refunds take nine days", "The night shift is short"]:
            agents.wait_until_succeeds(qualm("heron", "feed") + f" | grep '{title}'")

    with subtest("whoever has used up the starts of an hour gets one more"):
        server.succeed("systemctl start qualm-backup")
        server.fail("systemctl start qualm-backup")
        server.succeed("systemctl reset-failed qualm-backup && systemctl start qualm-backup")

    with subtest("without its disk a backup fails and writes nothing"):
        server.succeed("systemctl mask --runtime mnt-copies.mount && umount /mnt/copies")
        server.fail("systemctl start qualm-backup")
        server.succeed("journalctl -u qualm-backup | grep '/mnt/copies is not a mountpoint'")
        server.succeed("test ! -e /mnt/copies/qualm")
  '';
}
