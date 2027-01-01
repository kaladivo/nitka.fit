# Nitka MCP host

For optional iPhone alerts, follow the [Expo and MCP setup](../tracker/docs/assistant-alerts/README.md). Only the MCP server needs the Expo access token.

## Deploy

From the repository root, with the reviewed server and the root lockfile committed to HEAD, run

```sh
ops/deploy.sh root@HOST
```

Replace HOST with the droplet’s SSH address. The script sends the committed root `package.json` and `bun.lock` along with `mcp/`, `sync/`, `shared/` and `protocol/v1/schemas/`. It installs the MCP workspace’s production dependencies in a fresh release with the lockfile frozen and lifecycle scripts disabled.

The service switches to the new release and restarts. A failed local `/health` check restores the previous release, or stops the service on first deployment. The final public HTTPS check reports proxy or DNS failures separately. A rollback changes code only. The private state directory `/var/lib/nitka-mcp` persists across releases.

## Host configuration

On the dedicated Ubuntu host, Node 24 and Bun are root-owned binaries in `/usr/local/bin`. Verify Node against its [signed checksums](https://github.com/nodejs/release-keys) and Bun against the [release SHA-256 digest](https://github.com/oven-sh/bun/releases). Caddy uses its [stable Debian package](https://caddyserver.com/docs/install#debian-ubuntu-raspbian).

- Use a system user and group named `nitka-mcp` with no login shell. Root owns `/opt/nitka/releases`. systemd creates the private state directory.
- Install `nitka-mcp.service` in `/etc/systemd/system/`, `caddy.conf` as `/etc/systemd/system/caddy.service.d/privacy.conf` and `Caddyfile` as `/etc/caddy/Caddyfile`. Run `systemctl daemon-reload` and enable Caddy. Restart Caddy after config edits because its admin API is disabled.
- Allow incoming SSH, HTTP and HTTPS only, including UDP 443 for HTTP/3. Node binds to `127.0.0.1:8787`. Caddy returns 503 while the upstream is offline.
- Keep disk swap and Ubuntu Apport disabled. The host sets `kernel.core_pattern=/dev/null`. Both units disable core dumps and discard stdout and stderr to keep credentials and request data out of logs.
- Check `systemctl status nitka-mcp caddy`, `curl -fsS http://127.0.0.1:8787/health` on the host and `curl -fsS https://mcp.nitka.fit/health` externally. The service has a 220 MiB memory limit and a 128 MiB Node old-space limit.
