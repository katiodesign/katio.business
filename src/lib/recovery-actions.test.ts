import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  after: vi.fn<(callback: () => Promise<void>) => void>(),
  send: vi.fn(), config: vi.fn(), user: vi.fn(), create: vi.fn(), writeFile: vi.fn(), mkdir: vi.fn(), attempt: vi.fn(),
}));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("node:fs/promises", () => ({ mkdir: mocks.mkdir, writeFile: mocks.writeFile }));
vi.mock("@/lib/secrets", () => ({ encryptSecret: () => "encrypted-test-message" }));
vi.mock("@/lib/gmail", () => ({ getGmailConfig: mocks.config, sendRecoveryEmail: mocks.send }));
vi.mock("@/lib/db", () => ({ db: {
  $transaction: async (callback: (tx: unknown) => unknown) => callback({
    $executeRaw: vi.fn(),
    loginAttempt: { findUnique: mocks.attempt, upsert: vi.fn() },
    user: { findUnique: mocks.user },
    passwordReset: { updateMany: vi.fn(), create: mocks.create },
  }),
} }));

import { requestRecovery } from "./recovery-actions";

const gmail = { email: "sender@gmail.com", encryptedPassword: "cifrada" };
const recipient = "cliente@example.invalid";

function recoveryForm() {
  const form = new FormData();
  form.set("email", recipient);
  return form;
}

describe("recuperación por Gmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXTAUTH_URL", "https://katio.example.invalid");
    mocks.user.mockResolvedValue({ id: "user", active: true });
    mocks.create.mockResolvedValue({ id: "reset", expiresAt: new Date() });
    mocks.config.mockResolvedValue(gmail);
    mocks.send.mockResolvedValue(undefined);
    mocks.attempt.mockResolvedValue(null);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("entrega al correo registrado con un enlace al origen público, después de responder", async () => {
    await expect(requestRecovery({}, recoveryForm())).resolves.toEqual({ sent: true });
    expect(mocks.send).not.toHaveBeenCalled();

    await mocks.after.mock.calls[0][0]();
    expect(mocks.send).toHaveBeenCalledOnce();
    const [config, to, url] = mocks.send.mock.calls[0];
    expect(config).toEqual(gmail);
    expect(to).toBe(recipient);
    expect(url).toMatch(/^https:\/\/katio\.example\.invalid\/acceso\/restablecer\?token=[a-f0-9]{64}$/);
    expect(url).not.toContain(gmail.encryptedPassword);
    expect(mocks.writeFile).not.toHaveBeenCalled();
  });

  it("conserva la respuesta genérica si el envío falla o la cuenta no existe", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.send.mockRejectedValueOnce(new Error("SMTP falló"));
    await expect(requestRecovery({}, recoveryForm())).resolves.toEqual({ sent: true });
    await expect(mocks.after.mock.calls[0][0]()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("Katio: no se pudo entregar una solicitud de recuperación.");

    mocks.user.mockResolvedValueOnce(null);
    await expect(requestRecovery({}, recoveryForm())).resolves.toEqual({ sent: true });
    expect(mocks.after).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it("limita solicitudes repetidas sin generar otro enlace durante el intervalo", async () => {
    mocks.attempt.mockResolvedValueOnce({ lockedUntil: new Date(Date.now() + 30_000) });
    await expect(requestRecovery({}, recoveryForm())).resolves.toEqual({ sent: true });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("conserva el buzón cifrado local cuando no hay una cuenta de Gmail configurada", async () => {
    mocks.config.mockResolvedValueOnce(null);
    await expect(requestRecovery({}, recoveryForm())).resolves.toEqual({ sent: true });

    await mocks.after.mock.calls[0][0]();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/buzon-local[\\/]reset\.mail$/), "encrypted-test-message", { mode: 0o600 },
    );
  });
});
