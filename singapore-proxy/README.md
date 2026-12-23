# Singapore proxy configuration

AI Hub has two separate routes. This configuration leaves both direct by default. No VM, DNS record, public IP, account or certificate is created here.

| Setting | Applies to | Verification |
| --- | --- | --- |
| Remote browser switch | One Chromium session in the current AI Hub tab | A private Chromium page checks [IPinfo Lite](https://ipinfo.io/developers/lite-api) before the first demo page and every minute while connected. |
| Express `AEROLINK_PROXY_URL` | All Claude requests sent by this backend to AeroLink | The same HTTPS proxy dispatcher checks IPinfo before sending chat. Concurrent requests share the check and successful checks last 60 seconds. |

A successful check requires a public IP with country code SG. Set `SINGAPORE_EXIT_IP` in both services to require the same static address. A check can confirm the address observed by IPinfo. The final connection between AeroLink and its upstream provider is outside AI Hub's control. Provider policies, eligibility and regional restrictions still apply. The device's network settings stay unchanged.

## Local configuration for the proxy host

The generator creates a [V2Ray HTTP inbound](https://www.v2fly.org/en_US/config/protocols/http.html) with authentication and [TLS](https://www.v2fly.org/en_US/config/transport.html) on TCP 8388. It restricts outgoing connections to TCP 443 on the exact names `api.ipinfo.io`, `www.aerolink.ink` and the optional controlled demo host. The default outbound denies other destinations. A [Shadowsocks server](https://shadowsocks.org/doc/what-is-shadowsocks.html) speaks a different protocol and cannot use these proxy URLs directly.

Use Node 24 and a V2Ray binary supporting the v4 JSON configuration format. See [.env.example](.env.example) for the inputs. Configure the following in the environment of the generator.

- `TLS_CERT_FILE` and `TLS_KEY_FILE` are absolute paths to a TLS certificate chain and its private key on the proxy machine. The certificate must cover the proxy hostname and be trusted by Chromium and Node.
- `PROXY_PASSWORD` is a random 32–128 character base64url secret. For example, generate it in a private shell with `export PROXY_PASSWORD="$(openssl rand -hex 32)"`. Store it in a secret manager. The proxy username is `aihub`.
- `V2RAY_CONFIG` is a new absolute filename outside the repository. The generated JSON contains the password. It is created with mode 0600 and existing files are never overwritten.
- `PROXY_BIND` defaults to loopback for local testing. On a separately approved host, bind to its service interface and limit inbound traffic to the browser and Express services in the firewall. Block outgoing access to local, private and metadata ranges at the network layer. Use a fixed Singapore egress address.
- `PUBLIC_DEMO_ORIGIN` is optional. Use the same exact HTTPS origin as the browser service if testing public demo page requests. Keep it blank for the bundled demo.

Generate and validate the configuration from the repository root. These commands do not start a listener. Run them with the environment loaded and the proxy service account able to read the certificate files.

```sh
node singapore-proxy/configure.mjs
v2ray -test -config "$V2RAY_CONFIG"
```

The check uses the V2Ray 4 CLI. A configured host must run V2Ray with that file for a live connection. Keep network access restricted even with password authentication.

## AI Hub server settings

Configure each service privately. Use the same credential and proxy hostname for both if they should share an exit. The placeholder values below are illustrative.

```dotenv
# remote-browser-service/.env
SINGAPORE_PROXY_URL=https://aihub:REPLACE_PASSWORD@proxy.example.com:8388
IPINFO_TOKEN=REPLACE_TOKEN
SINGAPORE_EXIT_IP=
NO_PROXY=localhost,127.0.0.1
```

Compose sets both `HTTP_PROXY` and `HTTPS_PROXY` from `SINGAPORE_PROXY_URL`. Standalone Node also accepts these variables with identical URLs. Only local loopback clients may use plain HTTP. Only localhost and 127.0.0.1 can be listed in `NO_PROXY`. [Playwright applies the proxy](https://playwright.dev/docs/network#http-proxy) to the selected Chromium process. The approved demo is still the only interactive site.

```dotenv
# backend-server/.env, in addition to the existing AeroLink settings
AEROLINK_PROXY_URL=https://aihub:REPLACE_PASSWORD@proxy.example.com:8388
IPINFO_TOKEN=REPLACE_TOKEN
SINGAPORE_EXIT_IP=
```

Leave the URL blank for direct chat. Never prefix these secrets with `VITE_`. Validate Compose without printing expanded credentials using `docker compose config --quiet` in the browser service directory. Changes to environment variables require recreating the service with `docker compose up -d --build --force-recreate browser` or rebuilding and restarting the standalone process. Restart Express separately after any backend settings change.

## Checking the result

1. Open **Settings** on the portal and enable **Singapore proxy**. Starting with the switch off keeps the original direct connection. Switching while connected closes the previous session and starts a fresh one, clearing the current page and history. The preference remains in memory in this tab while the portal is open.
2. Open `/browse/demo` and start a session. The log lists successful IPinfo checks, their observed IP and elapsed time. The bundled pages require no public download. With a public demo, the observed peer address must match the verified IP when supplied. An unavailable check, a non-SG result or a changed address prevents use of that session. There is no automatic direct fallback.
3. Open **Server Status** to see this tab's connection. The remote session stays active between this page and the browser. Leaving both pages or reaching the idle limit closes it. The existing backend IP and health checks remain independent.
4. The Claude card on **Server Status** separately shows Express routing and the duration of the last successful reply, including the initial network check if required. Refresh reads recent results without calling the AI model. An enabled but unverified route blocks chat until verification succeeds.

The rolling connection log stays in browser memory and includes no message bodies, keys, cookies or typed input. The public demo check and IPinfo probe are separate. Local fixture tests do not prove a live Singapore address, third-party sign-up eligibility, provider availability or production latency.
