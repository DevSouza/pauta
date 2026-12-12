const dotenv = require("dotenv");
const nextJest = require("next/jest");
const { getTestEnvironment } = require("./tests/environment.cjs");

// Mesmas variáveis do desenvolvimento, trocando banco/porta pelos do slot (TEST_SLOT, padrão 1).
dotenv.config({ path: ".env.development", quiet: true });
Object.assign(process.env, getTestEnvironment());

const createJestConfig = nextJest({ dir: "." });

const jestConfig = createJestConfig({
    testEnvironment: "node",
    moduleDirectories: ["node_modules", "<rootDir>"],
    testTimeout: 60000,
    // Cache dentro do projeto (ignorado no git), não no diretório temporário do sistema.
    cacheDirectory: "<rootDir>/.jest-cache",
    // Só arquivos de teste dentro de tests/. Sem isso, o padrão do Jest pega scripts/test.mjs ("test.mjs") como
    // teste, e ele sobe outro Jest recursivamente.
    roots: ["<rootDir>/tests"],
    testMatch: ["**/*.test.js"],
    testPathIgnorePatterns: ["/node_modules/", "/\\.next/", "/\\.next-test-"],
    modulePathIgnorePatterns: ["<rootDir>/.next", "<rootDir>/.next-test-"],
});

module.exports = jestConfig;
