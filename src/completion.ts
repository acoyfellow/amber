const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const LEADING_WORD = new RegExp("^[A-Za-z_$][\\w$]*");

const WORD_CHAR = /[A-Za-z0-9_$]/;

const STATEMENT_WORDS = new Set(["if", "for", "while", "do", "return", "const", "let", "var", "function", "class", "try", "throw", "switch", "break", "continue", "await", "yield", "import", "export"]);

const DECLARATION_WORDS = new Set(["var", "let", "const", "function", "class"]);

const REGEX_PREVIOUS = new Set(["", "(", "[", "{", ",", ";", ":", "=", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">"]);

const REGEX_WORDS = new Set(["return", "throw", "case", "in", "of", "typeof", "void", "delete", "new", "await", "yield", "else", "do"]);

type Scan = { readonly depthAt: Array<number>; readonly code: Array<boolean> };

const prevCodeChar = (source: string, code: Array<boolean>, from: number): string => {
	let i = from;
	while (i >= 0 && (!code[i] || /\s/.test(source[i] ?? ""))) i--;
	return i < 0 ? "" : source[i] ?? "";
};

const prevCodeWord = (source: string, code: Array<boolean>, from: number): string => {
	let end = from;
	while (end >= 0 && (!code[end] || /\s/.test(source[end] ?? ""))) end--;
	let start = end;
	while (start >= 0 && code[start] && WORD_CHAR.test(source[start] ?? "")) start--;
	return source.slice(start + 1, end + 1);
};

const scan = (source: string): Scan => {
	const depthAt: Array<number> = [];
	const code: Array<boolean> = [];
	const templateBraces: Array<number> = [];
	let depth = 0;
	let index = 0;
	const mark = (isCode: boolean): void => {
		depthAt[index] = depth;
		code[index] = isCode;
		index++;
	};
	const scanTemplate = (): void => {
		while (index < source.length) {
			const c = source[index];
			if (c === "\\") {
				mark(false);
				if (index < source.length) mark(false);
				continue;
			}
			if (c === "`") {
				mark(false);
				return;
			}
			if (c === "$" && source[index + 1] === "{") {
				mark(false);
				mark(false);
				templateBraces.push(depth);
				depth++;
				return;
			}
			mark(false);
		}
	};
	while (index < source.length) {
		const char = source[index];
		const next = source[index + 1];
		if (char === "/" && next === "/") {
			while (index < source.length && source[index] !== "\n") mark(false);
			continue;
		}
		if (char === "/" && next === "*") {
			mark(false);
			mark(false);
			while (index < source.length && !(source[index - 2] === "*" && source[index - 1] === "/")) mark(false);
			continue;
		}
		if (char === '"' || char === "'") {
			mark(false);
			while (index < source.length && source[index] !== char) {
				if (source[index] === "\\") mark(false);
				mark(false);
			}
			if (index < source.length) mark(false);
			continue;
		}
		if (char === "`") {
			mark(false);
			scanTemplate();
			continue;
		}
		if (char === "/") {
			const prev = prevCodeChar(source, code, index - 1);
			const word = prevCodeWord(source, code, index - 1);
			if (REGEX_PREVIOUS.has(prev) || REGEX_WORDS.has(word)) {
				mark(false);
				let inClass = false;
				while (index < source.length) {
					const rc = source[index];
					if (rc === "\\") {
						mark(false);
						if (index < source.length) mark(false);
						continue;
					}
					if (rc === "[") inClass = true;
					else if (rc === "]") inClass = false;
					else if (rc === "/" && !inClass) {
						mark(false);
						break;
					} else if (rc === "\n") break;
					mark(false);
				}
				continue;
			}
		}
		if (char === "}" && templateBraces.length > 0 && depth - 1 === templateBraces[templateBraces.length - 1]) {
			templateBraces.pop();
			depth--;
			mark(false);
			scanTemplate();
			continue;
		}
		if (char === "{" || char === "(" || char === "[") {
			mark(true);
			depth++;
			continue;
		}
		if (char === "}" || char === ")" || char === "]") depth--;
		mark(true);
	}
	return { depthAt, code };
};

const skipHorizontal = (source: string, code: Array<boolean>, from: number): number => {
	let i = from;
	while (i < source.length) {
		const c = source[i];
		if (!code[i] && c !== "\n") {
			i++;
			continue;
		}
		if (c === " " || c === "\t" || c === "\r") {
			i++;
			continue;
		}
		break;
	}
	return i;
};

const skipSpace = (source: string, code: Array<boolean>, from: number): number => {
	let i = from;
	while (i < source.length && (!code[i] || /\s/.test(source[i] ?? ""))) i++;
	return i;
};

const matchParen = (source: string, code: Array<boolean>, open: number): number => {
	let nested = 0;
	for (let i = open; i < source.length; i++) {
		if (!code[i]) continue;
		if (source[i] === "(") nested++;
		else if (source[i] === ")") {
			nested--;
			if (nested === 0) return i;
		}
	}
	return -1;
};

const isArrowAfterParen = (source: string, code: Array<boolean>, closeParen: number): boolean => {
	let i = skipSpace(source, code, closeParen + 1);
	if (source[i] === "=" && source[i + 1] === ">") return true;
	if (source[i] === ":") {
		let angle = 0;
		let paren = 0;
		let brace = 0;
		for (i++; i < source.length; i++) {
			if (!code[i]) continue;
			const c = source[i];
			if (c === "<") angle++;
			else if (c === ">" && angle > 0) angle--;
			else if (c === "(") paren++;
			else if (c === ")" && paren > 0) paren--;
			else if (c === "{") brace++;
			else if (c === "}" && brace > 0) brace--;
			else if (angle === 0 && paren === 0 && brace === 0) {
				if (c === "=" && source[i + 1] === ">") return true;
				if (c === ";" || c === "\n") return false;
			}
		}
	}
	return false;
};

const isAsyncModifier = (source: string, code: Array<boolean>, start: number, end: number): boolean => {
	if (prevCodeChar(source, code, start - 1) === ".") return false;
	const next = skipHorizontal(source, code, end);
	if (next >= source.length || !code[next]) return false;
	if (source[next] === "(") {
		const close = matchParen(source, code, next);
		return close >= 0 && isArrowAfterParen(source, code, close);
	}
	if (!LEADING_WORD.test(source.slice(next))) return false;
	const word = LEADING_WORD.exec(source.slice(next))?.[0] ?? "";
	if (word === "function") return true;
	const afterWord = skipHorizontal(source, code, next + word.length);
	if (source[afterWord] === "=" && source[afterWord + 1] === ">") return true;
	if (source[afterWord] === "(") {
		const prev = prevCodeChar(source, code, start - 1);
		if (prev === "{" || prev === ";" || prev === "," || prev === "}") {
			const close = matchParen(source, code, afterWord);
			if (close >= 0) {
				const afterClose = skipSpace(source, code, close + 1);
				if (source[afterClose] === "{" || source[afterClose] === ":") return true;
			}
		}
	}
	return false;
};

const isAwaitKeyword = (source: string, code: Array<boolean>, start: number, end: number): boolean => {
	if (prevCodeChar(source, code, start - 1) === ".") return false;
	if (DECLARATION_WORDS.has(prevCodeWord(source, code, start - 1))) return false;
	const next = skipSpace(source, code, end);
	if (next >= source.length) return false;
	const c = source[next] ?? "";
	if (c === ":" || c === "=" || c === "," || c === ")" || c === "}" || c === ";" || c === ".") return false;
	return true;
};

export const stripAsyncAwait = (source: string): string => {
	const { code } = scan(source);
	const out = source.split("");
	let i = 0;
	while (i < source.length) {
		if (!code[i] || !WORD_CHAR.test(source[i] ?? "")) {
			i++;
			continue;
		}
		const start = i;
		while (i < source.length && code[i] && WORD_CHAR.test(source[i] ?? "")) i++;
		const word = source.slice(start, i);
		if (word === "await" && isAwaitKeyword(source, code, start, i)) {
			for (let k = start; k < i; k++) out[k] = " ";
		} else if (word === "async" && isAsyncModifier(source, code, start, i)) {
			for (let k = start; k < i; k++) out[k] = " ";
		}
	}
	return out.join("");
};

const CONTROL_WORDS = new Set(["if", "for", "while", "with", "switch", "catch"]);

export const hasTopLevelReturn = (source: string): boolean => {
	const { code } = scan(source);
	const fnBraceDepths: Array<number> = [];
	const parenControl: Array<boolean> = [];
	let braceDepth = 0;
	let pendingFnBody = false;
	let i = 0;
	while (i < source.length) {
		if (!code[i]) {
			i++;
			continue;
		}
		const c = source[i];
		if (c === "(") {
			parenControl.push(CONTROL_WORDS.has(prevCodeWord(source, code, i - 1)));
			i++;
			continue;
		}
		if (c === ")") {
			const isControl = parenControl.pop() ?? false;
			if (!isControl) {
				const next = skipSpace(source, code, i + 1);
				if (source[next] === "{" || source[next] === ":") pendingFnBody = true;
			}
			i++;
			continue;
		}
		if (c === "=" && source[i + 1] === ">") {
			const next = skipSpace(source, code, i + 2);
			if (source[next] === "{") pendingFnBody = true;
			i += 2;
			continue;
		}
		if (c === "{") {
			if (pendingFnBody && parenControl.length === 0) {
				fnBraceDepths.push(braceDepth);
				pendingFnBody = false;
			}
			braceDepth++;
			i++;
			continue;
		}
		if (c === "}") {
			braceDepth--;
			if (fnBraceDepths.length > 0 && fnBraceDepths[fnBraceDepths.length - 1] === braceDepth) fnBraceDepths.pop();
			i++;
			continue;
		}
		if (WORD_CHAR.test(c ?? "")) {
			const start = i;
			while (i < source.length && code[i] && WORD_CHAR.test(source[i] ?? "")) i++;
			const word = source.slice(start, i);
			if (word === "function" && prevCodeChar(source, code, start - 1) !== ".") {
				pendingFnBody = true;
			} else if (word === "return" && fnBraceDepths.length === 0 && prevCodeChar(source, code, start - 1) !== ".") {
				return true;
			}
			continue;
		}
		i++;
	}
	return false;
};

const splitTopLevel = (body: string): Array<string> => {
	const { depthAt, code } = scan(body);
	const parts: Array<string> = [];
	let start = 0;
	for (let index = 0; index < body.length; index++) {
		if (code[index] && depthAt[index] === 0 && body[index] === ",") {
			parts.push(body.slice(start, index));
			start = index + 1;
		}
	}
	parts.push(body.slice(start));
	return parts.map((part) => part.trim()).filter((part, position, all) => part !== "" || position < all.length - 1);
};

const isProperty = (part: string): boolean => {
	if (IDENTIFIER.test(part)) return !STATEMENT_WORDS.has(part);
	if (part.startsWith("...")) return part.length > 3;
	const key = /^([A-Za-z_$][\w$]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\d+|\[[^\]]+\])\s*:\s*(\S[\s\S]*)$/.exec(part);
	if (key === null || STATEMENT_WORDS.has(key[1] ?? "")) return false;
	const firstWord = LEADING_WORD.exec(key[2] ?? "")?.[0] ?? "";
	return !STATEMENT_WORDS.has(firstWord);
};

const looksLikeObject = (body: string): boolean => {
	const { depthAt, code } = scan(body);
	for (let index = 0; index < body.length; index++) if (code[index] && depthAt[index] === 0 && body[index] === ";") return false;
	const parts = splitTopLevel(body);
	return parts.length > 0 && parts.every((part) => part !== "" && isProperty(part));
};

export const wrapTrailingObject = (source: string): string => {
	const { depthAt, code } = scan(source);
	let end = source.length - 1;
	while (end >= 0 && (!code[end] || /\s/.test(source[end] ?? ""))) end--;
	if (source[end] === ";") end--;
	while (end >= 0 && (!code[end] || /\s/.test(source[end] ?? ""))) end--;
	if (source[end] !== "}" || depthAt[end] !== 0) return source;
	let open = end - 1;
	while (open >= 0 && !(code[open] && source[open] === "{" && depthAt[open] === 0)) open--;
	if (open < 0) return source;
	let before = open - 1;
	while (before >= 0 && (!code[before] || /\s/.test(source[before] ?? ""))) before--;
	const previous = before < 0 ? "" : source[before];
	if (previous !== "" && previous !== ";" && previous !== "}") return source;
	if (!looksLikeObject(source.slice(open + 1, end))) return source;
	return `${source.slice(0, open)}(${source.slice(open, end + 1)})${source.slice(end + 1)}`;
};

export const prepareSource = (source: string): string => {
	const cleaned = stripAsyncAwait(source);
	if (hasTopLevelReturn(cleaned)) return `(function () { ${cleaned}\n})()`;
	return wrapTrailingObject(cleaned);
};
