/**
 * Monaco is bundled locally (no CDN), and the POORIA grammar below is derived
 * from the normative spec: statement terminator `.`, block intro words
 * (`then`/`do`) with `end`, no `=` operator, `#` comments, module member access.
 */
import * as monaco from 'monaco-editor';
import { loader } from '@monaco-editor/react';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';

self.MonacoEnvironment = {
  getWorker: () => new editorWorker(),
};

loader.config({ monaco });

export const POORIA_LANGUAGE = 'pooria';

monaco.languages.register({ id: POORIA_LANGUAGE, extensions: ['.pooria', '.pooria'], aliases: ['POORIA', 'pooria'] });

monaco.languages.setLanguageConfiguration(POORIA_LANGUAGE, {
  comments: { lineComment: '#' },
  brackets: [
    ['{', '}'],
    ['[', ']'],
    ['(', ')'],
  ],
  autoClosingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
    { open: '(', close: ')' },
    { open: '"', close: '"' },
  ],
  surroundingPairs: [
    { open: '{', close: '}' },
    { open: '[', close: ']' },
    { open: '(', close: ')' },
    { open: '"', close: '"' },
  ],
  indentationRules: {
    increaseIndentPattern: /\b(then|do|else|function.*)\s*$/,
    decreaseIndentPattern: /^\s*(end|else\b|else if\b)/,
  },
});

const KEYWORDS = [
  'use', 'type', 'function', 'native', 'as',
  'let', 'fix', 'be', 'set', 'to',
  'if', 'then', 'else', 'while', 'do',
  'for', 'in', 'from', 'by',
  'return', 'break', 'continue', 'raise',
  'attempt', 'rescue', 'end',
  'and', 'or', 'not',
];

const PRELUDE = ['print', 'input', 'len', 'type_of', 'to_text', 'to_int', 'to_num'];
const MODULES = ['IO', 'Files', 'Strings', 'Collections', 'Conversion', 'Math', 'Time', 'JSON', 'Binary', 'Encoding', 'Net', 'HTTP', 'Web', 'API', 'DB'];
const TYPES = ['Int', 'Num', 'Bool', 'Text', 'Void', 'Nil', 'Any', 'Func', 'Error', 'List', 'Map'];

monaco.languages.setMonarchTokensProvider(POORIA_LANGUAGE, {
  defaultToken: '',
  tokenPostfix: '.pooria',
  keywords: KEYWORDS,
  prelude: PRELUDE,
  modules: MODULES,
  types: TYPES,
  tokenizer: {
    root: [
      [/#.*$/, 'comment'],
      [/[a-zA-Z_][\w]*/, {
        cases: {
          '@keywords': 'keyword',
          '@prelude': 'predefined',
          '@modules': 'type.identifier',
          '@types': 'type',
          '@default': 'identifier',
        },
      }],
      { include: '@whitespace' },
      [/0[xX][0-9a-fA-F_]+/, 'number.hex'],
      [/\d[\d_]*\.\d[\d_]*(?:[eE][+-]?\d+)?/, 'number.float'],
      [/\d[\d_]*(?:[eE][+-]?\d+)?/, 'number'],
      [/"([^"\\]|\\.)*$/, 'string.invalid'],
      [/"/, { token: 'string.quote', bracket: '@open', next: '@string' }],
      [/[{}()[\]]/, '@brackets'],
      [/==|!=|<=|>=|[-+*/%<>]/, 'operator'],
      [/[.,:]/, 'delimiter'],
    ],
    whitespace: [[/[ \t\r\n]+/, 'white']],
    string: [
      [/[^\\"]+/, 'string'],
      [/\\./, 'string.escape.invalid'],
      [/"/, { token: 'string.quote', bracket: '@close', next: '@pop' }],
    ],
  },
} as any);

monaco.languages.registerCompletionItemProvider(POORIA_LANGUAGE, {
  provideCompletionItems: (model, position) => {
    const word = model.getWordUntilPosition(position);
    const range = {
      startLineNumber: position.lineNumber,
      endLineNumber: position.lineNumber,
      startColumn: word.startColumn,
      endColumn: word.endColumn,
    };
    const suggestions = [
      ...KEYWORDS.map((keyword) => ({
        label: keyword,
        kind: monaco.languages.CompletionItemKind.Keyword,
        insertText: keyword,
        range,
      })),
      ...PRELUDE.map((name) => ({
        label: name,
        kind: monaco.languages.CompletionItemKind.Function,
        insertText: name === 'print' ? 'print(${1:value})' : name,
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range,
      })),
      ...MODULES.map((module) => ({
        label: module,
        kind: monaco.languages.CompletionItemKind.Module,
        insertText: module,
        range,
      })),
      {
        label: 'snippet: main program',
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertText: 'print("Hello, POORIA!").\n',
        range,
      },
      {
        label: 'snippet: function',
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertText: 'function ${1:name}(${2:a} as ${3:Int}) as ${4:Int}\n  return ${5:a}.\nend\n',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range,
      },
      {
        label: 'snippet: for loop',
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertText: 'for ${1:i} from 1 to ${2:10} do\n  print(to_text(${1:i})).\nend\n',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range,
      },
      {
        label: 'snippet: attempt rescue',
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertText: 'attempt\n  ${1:raise "problem".}\nrescue e as Error\n  print(e.message).\nend\n',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range,
      },
    ];
    return { suggestions };
  },
});

monaco.editor.defineTheme('pooria-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '8b949e', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'facc15' },
    { token: 'predefined', foreground: '79c0ff' },
    { token: 'type.identifier', foreground: 'd2a8ff' },
    { token: 'type', foreground: '7ee787' },
    { token: 'number', foreground: 'ffa657' },
    { token: 'number.hex', foreground: 'ffa657' },
    { token: 'number.float', foreground: 'ffa657' },
    { token: 'string', foreground: 'a5d6ff' },
    { token: 'operator', foreground: 'ff7b72' },
    { token: 'delimiter', foreground: '8b949e' },
    { token: 'identifier', foreground: 'e6edf3' },
  ],
  colors: {
    'editor.background': '#0b0f14',
    'editor.foreground': '#e6edf3',
    'editorLineNumber.foreground': '#484f58',
    'editorLineNumber.activeForeground': '#8b949e',
    'editor.selectionBackground': '#264f78',
    'editorCursor.foreground': '#facc15',
    'editor.lineHighlightBackground': '#161b22',
  },
});

monaco.editor.defineTheme('pooria-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6e7781', fontStyle: 'italic' },
    { token: 'keyword', foreground: '9a6700' },
    { token: 'predefined', foreground: '0550ae' },
    { token: 'type.identifier', foreground: '8250df' },
    { token: 'type', foreground: '116329' },
    { token: 'number', foreground: 'b35900' },
    { token: 'string', foreground: '0a3069' },
    { token: 'operator', foreground: 'cf222e' },
  ],
  colors: {
    'editor.background': '#ffffff',
    'editor.foreground': '#0d1117',
  },
});
