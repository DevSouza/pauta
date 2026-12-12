import { createHash, randomBytes } from "node:crypto";

// Tokens opacos (sessão, confirmação de e-mail, recuperação de senha, convites).
// O valor em texto puro só existe no cookie ou no link do e-mail; o banco guarda o SHA-256 dele. Um vazamento do
// banco não permite usar nenhum token.

// 32 bytes = 256 bits de entropia, em base64url (43 caracteres, seguro em URL e cookie).
function generate(bytes = 32) {
    return randomBytes(bytes).toString("base64url");
}

// SHA-256 em hexadecimal (64 caracteres), o formato das colunas `token_hash`.
function hash(token) {
    return createHash("sha256").update(String(token)).digest("hex");
}

const token = {
    generate,
    hash,
};

export default token;
