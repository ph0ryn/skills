# API 開発

- 決済処理は変更しない。
- 外部入力は必ず検証する。
- lint は固定版 v2.3.1 に合わせる。https://example.com/config/v2.3.1 を参照。
- 認証ミドルウェアは validateToken() の後に requireRole() を呼ぶ。
- ジョブの状態は idle / running / done / error。GET /jobs は id、status、createdAt を返す。
- 現在はキャッシュに Redis を使っている。
