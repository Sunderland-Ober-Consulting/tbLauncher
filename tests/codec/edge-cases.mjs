// Edge cases for Json.SerializeIndented (the page's layout, JSON.stringify(v, null, "\t")): each entry is one JSON text on one
// line, in ASCII (a non-ASCII character is a \u escape, so that a lone surrogate can be written down). run.mjs writes them
// to work/edge-json.txt for the tB test, compare.mjs computes the expected text from the same list.

export const EDGE_CASES = [
  // empty and nested containers
  String.raw`{}`,
  String.raw`[]`,
  String.raw`[[],{},[[]],[{}],{"a":{}}]`,
  String.raw`{"a":{},"b":[],"c":[{}],"d":{"e":[1,[2,[3]]]},"f":{"g":{"h":{"i":[]}}}}`,
  String.raw`{"x":[1,2,3],"y":{"z":null,"t":true,"f":false},"s":"text"}`,
  String.raw`[[[[[[[[[[]]]]]]]]]]`,
  // a top-level scalar
  "null",
  "true",
  "false",
  "0",
  String.raw`"a"`,
  // escapes: the short forms, controls, a lone surrogate, a pair, the characters JSON.stringify leaves alone
  String.raw`"quote \" backslash \\ solidus \/ b \b f \f n \n r \r t \t"`,
  String.raw`"controls \u0000 \u0001 \u001f \u007f \u0080 é €     ﻿"`,
  String.raw`"pairs 😀 lone \ud800 \udc00 \udbff x \ude00 y"`,
  String.raw`{"k\u0000ey":1,"":2,"😀":3,"a\nb":4,"q\"uote":5}`,
  // numbers: integers, fractions, exponents, zeros, the 21-digit limit of the plain form
  String.raw`[0,-0,1,-1,10,100,1000000,-123456789012345]`,
  String.raw`[1.0,1.5,-0.25,0.50,0.1,0.2,3.14159,100.25,1.000]`,
  String.raw`[1e3,1E+2,1e-7,0.000001,0.0000001,1e20,1e21,1.5e22,12e-2,0e5,0.0,-0.0e1,1e0,1.5E3]`,
  String.raw`[123456789012345,12345678901234.5,0.123456789012345,1e100,1.5e-10,100000000000000000000,1000000000000000000000]`,
  // key order: array-index keys first and ascending, the others as they came; a repeated key keeps its first place
  String.raw`{"b":1,"2":2,"a":3,"1":4,"01":5,"4294967295":6,"4294967294":7,"-1":8,"1.5":9,"0":10}`,
  String.raw`{"a":1,"b":2,"a":3}`,
];
