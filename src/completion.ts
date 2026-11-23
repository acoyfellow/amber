const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const LEADING_WORD = new RegExp("^[A-Za-z_$][\\w$]*");

const STATEMENT_WORDS = new Set(["if", "for", "while", "do", "return", "const", "let", "var", "function", "class", "try", "throw", "switch", "break", "continue", "await", "yield", "import", "export"]);

type Scan = { readonly depthAt: Array<number>; readonly code: Array<boolean> };

const scan = (source: string): Scan => {
	const depthAt: Array<number> = [];
	const code: Array<boolean> = [];
	let depth = 0;
	let index = 0;
	const mark = (isCode: boolean): void => {
		depthAt[index] = depth;
		code[index] = isCode;
		index++;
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
		if (char === '"' || char === "'" || char === "`") {
			mark(false);
			while (index < source.length && source[index] !== char) {
				if (source[index] === "\\") mark(false);
				mark(false);
			}
			mark(false);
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
