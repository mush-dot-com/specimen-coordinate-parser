# specimen-coordinate-parser

[English](README.md)

標本ラベルから緯度経度の候補を抽出します。

## 導入と使用例

```sh
npm install https://github.com/mush-dot-com/specimen-coordinate-parser/archive/refs/tags/v0.1.0.tar.gz
```

```js
import { parseCoordinates } from 'specimen-coordinate-parser';
console.log(parseCoordinates('12°30′ N 145°15′ W'));
```

軸順や符号と方角の矛盾を確認してください。地名検索や測地系変換は行いません。

[TypeScript](index.d.ts) · [ESM](examples/basic.mjs)

## 開発

Node.jsでリポジトリのルートから実行できます。外部依存やビルドは不要です。

```sh
npm test
node examples/basic.mjs
```

[MIT](LICENSE)
