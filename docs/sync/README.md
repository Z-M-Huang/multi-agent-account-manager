# Sync devices and back up your data

[Home](../../README.md) · [简体中文](README.zh-CN.md)

1. In Sync, select the accounts to transfer. Proxy and pool settings are optional. Treat backups as private because they can include login state, groups and notes.
2. For nearby devices choose LAN QR Sync. The encrypted link expires after three minutes or three pulls. The optional relay uses upstream infrastructure by default. You can [host your own](../../relay-worker/).
3. For a backup, export an encrypted `.maam` file. Keep its password separately. Import on the destination and verify the merged records before removing anything.

For ongoing sync, choose WebDAV or a [self-hosted server](../../sync-server/README.md). The example Docker image belongs to upstream. The [Workers implementation](../../sync-server-cf/) is another option.

Adapted from ldjx7’s documentation by Z-M-Huang for the independent Diehao fork.
