# 返金 API

期限を過ぎた申請には 422 を返す。

## パラメータ一覧

- POST /refunds — orderId, amount, reason
- GET /refunds — cursor, limit, status
- GET /refunds/{id} — id, expand
- POST /refunds/{id}/cancel — id, reason
- GET /refunds/export — from, to, format, status

最終更新日 2026-11-17

## 変更履歴

- 2026-11-17 初版
