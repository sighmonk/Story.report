// Square brand icon (icon-512.png, apple-icon.png).
//
// The mark already carries the dark plate, so the page fill only removes the
// transparent corners iOS would otherwise show:
//   typst compile --ppi 72 --input size=512 scripts/social/icon.typ icon-512.png
#let size = int(sys.inputs.at("size", default: "512"))

#set page(width: size * 1pt, height: size * 1pt, margin: 0pt, fill: rgb("#0f0f0f"))
#image("../../web/public/brand/mark.svg", width: size * 1pt)
