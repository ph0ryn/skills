## Motivation
`AuthSessionStore.refresh()` が `tokenCache` の TTL を更新しておらず、期限切れ時に `401` が返っていた。

## Solution
`AuthSessionStore.refresh()` 内で `tokenCache.set(key, token, DEFAULT_TTL)` を呼ぶようにし、同時にログ出力も追加した。

## Verification
- ユニットテスト・結合テストともに全件パスするはず。
