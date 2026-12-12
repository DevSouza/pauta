import { Algorithm, hash as argon2Hash, verify as argon2Verify } from "@node-rs/argon2";

// Senhas com Argon2id (parâmetros mínimos recomendados pela OWASP: 19 MiB, 2 iterações, 1 thread).
// O hash sai no formato PHC ($argon2id$v=19$m=...), que guarda os parâmetros junto: dá para endurecer os valores
// no futuro sem invalidar as senhas antigas.

const OPTIONS = {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
};

export const MIN_LENGTH = 8;
export const MAX_LENGTH = 128;

// Hash de uma senha que não existe, usado quando o usuário não é encontrado no login: assim a resposta demora o
// mesmo tanto e não revela quais e-mails têm conta.
let dummyHashPromise;

async function hash(plainPassword) {
    return argon2Hash(plainPassword, OPTIONS);
}

async function compare(plainPassword, storedHash) {
    if (!storedHash) {
        await spendEquivalentTime(plainPassword);
        return false;
    }

    try {
        return await argon2Verify(storedHash, plainPassword);
    } catch {
        return false;
    }
}

async function spendEquivalentTime(plainPassword) {
    dummyHashPromise ??= argon2Hash("pauta-dummy-password", OPTIONS);
    try {
        await argon2Verify(await dummyHashPromise, plainPassword || "");
    } catch {
        // Ignorado: só serve para gastar o mesmo tempo de uma verificação real.
    }
}

const password = {
    hash,
    compare,
    spendEquivalentTime,
    MIN_LENGTH,
    MAX_LENGTH,
};

export default password;
