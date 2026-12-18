# Generated media

Enable the API Gateway and configure an eligible model alias. In **Built-in Brain → MCP Extensions → Local MCP Server**, enable the server, set **Listen IP** and **Port**, then click **Save Local Server**. Check that the status shows **Running**. The default is `127.0.0.1:19732`.

| Listen IP | Available on the selected port |
|---|---|
| `127.0.0.1` | Desktop control at `/mcp`, media at `/media/mcp` and the HTTP routes below |
| Another loopback address or a private IPv4 address assigned to this computer | Only `/media/mcp` and the HTTP media routes below |

Saving moves the single listener off its previous address. The IP stays on this device and is independent of the gateway's LAN setting. Enter just the address. Wildcards, public addresses, hostnames and URLs are rejected.

**HTTP is unencrypted.** Use a LAN address only over an encrypted connection that protects the gateway key and file contents all the way to Diehao. Otherwise keep the loopback default. If using an authenticated entry point, forward only `/media/mcp` and the HTTP media routes you need.

The media routes check the enabled gateway's current Bearer or X-API-Key credential on every request. The desktop token cannot authorize media. One gateway key represents **one shared principal**. Anyone authorized under that principal can read its registered jobs for eligible accounts. Do not share it between untrusted clients. An intermediary must authenticate its own clients and separately authenticate to Diehao. An HTTP client must configure its own trusted API origin and credential. Never forward another service's token.

## Request an original

Connect an MCP client to `/media/mcp`. Use `server/discover` for 2026-07-28 or `initialize` for earlier supported revisions. The server advertises eligible model aliases in `tools/list`. Pass the following arguments to `send_prompt` or send them as JSON to `POST /v1/requests`.

```json
{
  "model": "video",
  "kind": "video",
  "prompt": "Generate a short video of a sailboat at sunrise.",
  "idempotency_key": "cf46ea2b-e7dd-4a04-a212-f3472b05164d"
}
```

Choose an enabled alias and use `image` or `video`. Generate a fresh UUID for each intended submission. Retry the same body with the same UUID after a lost response. A reused UUID with different input returns a conflict. Receipts in the existing account database survive restart. An interrupted job is reported as failed and is never resubmitted automatically.

| MCP operation | HTTP equivalent |
|---|---|
| `get_request_status` with `request_id` | `GET /v1/requests/{request_id}` |
| `list_attachments` with `request_id` | `GET /v1/requests/{request_id}/files` |
| `get_attachment` with `file_id` | `GET /v1/files/{file_id}` |
| `resources/read` with the returned `uri` | `GET /v1/files/{file_id}/content` |

Poll through `pending`, `processing` and `retrieving`. Generation can finish while retrieval is still pending. Check `error` on terminal results. A `completed` request can report `original_missing`, `original_timeout` or `too_large` if retrieval failed. Only download files whose status is `available`. No global listing is provided. Discover `diehao://media/{file_id}` via `resources/templates/list`.

For example, use `list_attachments({"request_id":"req_example"})` and pass a returned link to `resources/read`.

```json
{"jsonrpc":"2.0","id":3,"method":"resources/read","params":{"uri":"diehao://media/file_example"}}
```

The example shows the request body for an initialized 2025 client. A 2026 client also sends the protocol version and client capabilities in `params._meta` and the matching `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` HTTP headers.

A resource read returns one binary blob. Decode it to a safe, new file in the client's workspace. The raw MCP ceiling is 11 MiB per original to leave room for Base64 and framing in a 16 MiB event. Above that, metadata omits the resource link, reports `mcp_error=too_large` and supplies a relative `download_path`. A direct read returns a `too_large` error. Some intermediaries convert errors to text. Require one matching URI, MIME type and blob before saving. Clients may have lower limits.

For HTTP, resolve only the returned relative path against the configured API origin. Reject cross-origin redirects. Resume with a single `Range: bytes=N-` and the original strong ETag as `If-Range`. Append only after checking the 206 range starts at N. A 200 response contains the full file. A 416 response gives the current length in `Content-Range`. Verify the saved file's byte count and SHA-256 against metadata before use.

The existing media cache governs file lifetime. It prunes by count and total size with a recent-file safeguard. There is no fixed expiry. Missing cache entries use the existing recovery path when a sync reference is available. Evicted originals return 410. Changed or unreadable files are unavailable. Polling and reading never initiate a new generation.

## Integration limits

The public checkout has gateway settings and provider protocols. Gateway configuration UI, pool selection and the official HTTP server require the optional extension. The public listener uses enabled single-account Muse and Hark aliases with authenticated accounts. It refuses ambiguous or multi-account aliases with `gateway_routing_required`. Desktop provider sign-in cookie access is implemented on Windows and macOS. The Linux build can run local fixture tests but cannot read these provider cookies.

Muse uses an isolated Studio turn, exact session and request history, and original retrieval up to the existing 200 MiB ceiling. Hark uses the matching reply's attachments with the ordinary 15 MiB inline, 10 MiB HTTP image and 25 MiB HTTP video limits. Preview-only results are ineligible. Both providers use the existing account protocol lock. A request can register up to ten outputs.

To enable pool routing, the extension maintainer must pass its existing authorized account choice into the reservation step, retain it on retries, and authorize reads against the same pool membership. To publish on the official gateway port, bind the file and status handlers to its authenticated routes and associate its request IDs with the same receipts. Existing chat completions do not automatically create these receipts.

## Local verification

Run `cargo test --locked --lib` from `src-tauri`. For the separate fixture tests, set `DIEHAO_MEDIA_FIXTURES` to a directory with an approximately 1 MiB `image.png` and valid `8.mp4`, `11.mp4`, `15.mp4`, `25.mp4`, `50.mp4`, `100.mp4` files sized in MiB, plus `11-plus-one.mp4` at 11 MiB + 1 byte. Run `cargo test --locked --lib session_manager::media -- --ignored --nocapture --test-threads=1`.

`provider_originals` exercises the Studio inline decoder and ordinary HTTP ingestion limits. `saved_originals` starts with cached bytes and compares client files after full and resumed HTTP transfers and MCP reads. The tests use isolated account databases, synthetic credentials, loopback sockets and temporary client workspaces. They do not contact a provider.

Filter the application diagnostics for `[media]` and the request ID. Look for acceptance, retries, status changes and terminal errors. If a response was lost, check the original request before taking any action that could incur another generation charge.
