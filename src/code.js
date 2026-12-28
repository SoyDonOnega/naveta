// Code in a Markdown note (fenced blocks and `inline code`): a [[link]] written
// inside it is text. Shared by the editor (app.js) and the server (relink).
export const CODE = /^[ \t>]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t>]*\1[ \t]*(?=\n|$)|$(?![\s\S]))|(`+)(?!`)[^\n]*?\2(?!`)/gm
