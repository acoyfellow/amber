const BODY = `var __amberTool = globalThis.tool;
var __amberOffset = __OFFSET__;
var __amberAt = function () {
  var lines = String(new Error().stack || "").split("\\n");
  for (var i = 0; i < lines.length; i++) {
    var m = /<program>:(\\d+)/.exec(lines[i]);
    if (m && Number(m[1]) > __amberOffset) return Number(m[1]) - __amberOffset;
  }
  return 0;
};
var __amberRandom = { s: (Date.now() % 4294967295) || 1 };
globalThis.tool = function (name, args) {
  var reply;
  try { reply = __amberTool(name, { a: args === undefined ? null : args, at: __amberAt() }); }
  catch (cause) {
    if (cause instanceof TypeError && /cannot be suspended/.test(String(cause.message))) {
      var hint = new TypeError('tool("' + name + '") was called inside a native callback (such as sort, replace, a getter, or a thisArg callback) that cannot pause. Move the tool() call out of that callback.');
      hint.name = "NotPausable";
      throw hint;
    }
    throw cause;
  }
  if (reply !== null && typeof reply === "object") {
    if (typeof reply.r === "number") __amberRandom.s = (reply.r >>> 0) || 1;
    if (reply.t) { var error = new Error(reply.t.message); error.name = reply.t.name; throw error; }
    return reply.v;
  }
  return reply;
};
Math.random = function () {
  var x = __amberRandom.s;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  __amberRandom.s = x >>> 0;
  return (x >>> 0) / 4294967296;
};
Array.prototype.forEach = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  for (var i = 0; i < len; i++) if (i in this) {
    if (thisArg === undefined) fn(this[i], i, this); else fn.call(thisArg, this[i], i, this);
  }
};
Array.prototype.map = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  var out = new Array(len);
  for (var i = 0; i < len; i++) if (i in this) {
    out[i] = thisArg === undefined ? fn(this[i], i, this) : fn.call(thisArg, this[i], i, this);
  }
  return out;
};
Array.prototype.filter = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  var out = [];
  for (var i = 0; i < len; i++) if (i in this) {
    var ok = thisArg === undefined ? fn(this[i], i, this) : fn.call(thisArg, this[i], i, this);
    if (ok) out.push(this[i]);
  }
  return out;
};
Array.prototype.flatMap = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  var out = [];
  for (var i = 0; i < len; i++) if (i in this) {
    var part = thisArg === undefined ? fn(this[i], i, this) : fn.call(thisArg, this[i], i, this);
    if (Array.isArray(part)) { for (var j = 0; j < part.length; j++) out.push(part[j]); }
    else out.push(part);
  }
  return out;
};
Array.prototype.find = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  for (var i = 0; i < len; i++) {
    var ok = thisArg === undefined ? fn(this[i], i, this) : fn.call(thisArg, this[i], i, this);
    if (ok) return this[i];
  }
  return undefined;
};
Array.prototype.findIndex = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  for (var i = 0; i < len; i++) {
    var ok = thisArg === undefined ? fn(this[i], i, this) : fn.call(thisArg, this[i], i, this);
    if (ok) return i;
  }
  return -1;
};
Array.prototype.some = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  for (var i = 0; i < len; i++) if (i in this) {
    var ok = thisArg === undefined ? fn(this[i], i, this) : fn.call(thisArg, this[i], i, this);
    if (ok) return true;
  }
  return false;
};
Array.prototype.every = function (fn, thisArg) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  for (var i = 0; i < len; i++) if (i in this) {
    var ok = thisArg === undefined ? fn(this[i], i, this) : fn.call(thisArg, this[i], i, this);
    if (!ok) return false;
  }
  return true;
};
Array.prototype.reduce = function (fn) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  var i = 0;
  var acc;
  if (arguments.length >= 2) acc = arguments[1];
  else {
    while (i < len && !(i in this)) i++;
    if (i >= len) throw new TypeError("Reduce of empty array with no initial value");
    acc = this[i++];
  }
  for (; i < len; i++) if (i in this) acc = fn(acc, this[i], i, this);
  return acc;
};
Array.prototype.reduceRight = function (fn) {
  if (typeof fn !== "function") throw new TypeError(fn + " is not a function");
  var len = this.length >>> 0;
  var i = len - 1;
  var acc;
  if (arguments.length >= 2) acc = arguments[1];
  else {
    while (i >= 0 && !(i in this)) i--;
    if (i < 0) throw new TypeError("Reduce of empty array with no initial value");
    acc = this[i--];
  }
  for (; i >= 0; i--) if (i in this) acc = fn(acc, this[i], i, this);
  return acc;
};
var __amberAll = Promise.all;
Promise.all = function (items) {
  var out = [];
  for (var x of items) {
    if (x !== null && (typeof x === "object" || typeof x === "function") && typeof x.then === "function") return __amberAll.call(Promise, items);
    out.push(x);
  }
  return out;
};
var __amberAllSettled = Promise.allSettled;
Promise.allSettled = function (items) {
  var out = [];
  for (var x of items) {
    if (x !== null && (typeof x === "object" || typeof x === "function") && typeof x.then === "function") return __amberAllSettled.call(Promise, items);
    out.push({ status: "fulfilled", value: x });
  }
  return out;
};
`;

export const PRELUDE_LINES = BODY.split("\n").length - 1;

export const PRELUDE = BODY.replace("__OFFSET__", String(PRELUDE_LINES));

export type Envelope = { readonly v?: unknown; readonly t?: { readonly name: string; readonly message: string }; readonly r?: number };

export const value = (result: unknown): string => JSON.stringify({ v: result === undefined ? null : result });

export const thrown = (name: string, message: string): string => JSON.stringify({ t: { name, message } });

export const reseeded = (envelope: string, seed: number): string => JSON.stringify({ ...JSON.parse(envelope), r: seed });
