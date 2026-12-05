/**
 * The generated app's auth mailer (template/app/mail/auth-mailer.ts). Before 2026-12-02 nothing
 * was bound under AuthMailerToken, so reset, verification and invitation mail went nowhere. The
 * rules: a real transport sends; local development keeps the mail in storage/logs/mail.log; any
 * other environment never writes a link anywhere and fails every mail with a setup error.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  type AuthMailLike,
  AuthMailNotConfiguredError,
  authMailContent,
  createAuthMailer,
  type FrameworkMailerLike,
} from '../template/app/mail/auth-mailer.ts'

const LINK = 'http://localhost:3000/reset-password/s3cr3t-reset-link-value'
const RESET: AuthMailLike = { kind: 'password-reset', to: 'ada@example.test', url: LINK }

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
function logFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'skel-mail-'))
  dirs.push(dir)
  return join(dir, 'storage', 'logs', 'mail.log')
}

/** A framework mailer stand-in that records what it was asked to send. */
function recorder(transportName: string) {
  const sent: { text: string; to: string; subject: string }[] = []
  const mailer: FrameworkMailerLike = {
    transportName,
    raw: async (text, options) => {
      sent.push({ text, ...options })
      return {}
    },
  }
  return { mailer, sent }
}

describe('auth mailer', () => {
  it('sends through a real framework transport, in every environment', async () => {
    for (const environment of ['production', 'local']) {
      const { mailer, sent } = recorder('smtp')
      const warnings: string[] = []
      const file = logFile()
      await createAuthMailer({
        environment,
        mailer,
        devLogFile: file,
        warn: (m) => warnings.push(m),
      }).send(RESET)
      expect(sent).toEqual([
        {
          to: 'ada@example.test',
          subject: 'Reset your password',
          text: expect.stringContaining(LINK),
        },
      ])
      expect(existsSync(file)).toBe(false)
      expect(warnings).toEqual([])
    }
  })

  it('local development keeps the whole mail, link included, in storage/logs/mail.log', async () => {
    for (const environment of ['local', 'testing']) {
      const file = logFile()
      const mailer = createAuthMailer({ environment, devLogFile: file, warn: () => undefined })
      await mailer.send(RESET)
      await mailer.send({ kind: 'verify-email', to: 'bo@example.test', url: `${LINK}-2` })
      const text = readFileSync(file, 'utf8')
      expect(text).toContain('To: ada@example.test')
      expect(text).toContain(LINK)
      expect(text).toContain('Subject: Confirm your email address')
      expect(text).toContain(`not sent: APP_ENV=${environment}`)
    }
  })

  it("a framework 'log' or 'array' transport counts as no transport (it would deliver nothing)", async () => {
    const { mailer, sent } = recorder('log')
    const file = logFile()
    await createAuthMailer({
      environment: 'local',
      mailer,
      devLogFile: file,
      warn: () => undefined,
    }).send(RESET)
    expect(sent).toEqual([])
    expect(readFileSync(file, 'utf8')).toContain(LINK)
  })

  it('production without a transport: no link anywhere, a setup error per mail, one warning at boot', async () => {
    for (const environment of ['production', 'staging']) {
      for (const transport of [undefined, recorder('array'), recorder('log')]) {
        const warnings: string[] = []
        const file = logFile()
        const mailer = createAuthMailer({
          environment,
          mailer: transport?.mailer,
          devLogFile: file,
          warn: (m) => warnings.push(m),
        })
        const error = await mailer.send(RESET).then(
          () => undefined,
          (e: unknown) => e,
        )
        expect(error).toBeInstanceOf(AuthMailNotConfiguredError)
        expect(String(error)).toMatch(/MAIL_MAILER/)
        expect(String(error)).not.toContain(LINK)
        expect(warnings).toHaveLength(1)
        expect(warnings.join('')).not.toContain(LINK)
        expect(existsSync(file)).toBe(false)
        expect(transport?.sent ?? []).toEqual([])
      }
    }
  })

  it('writes every kind of auth mail, with its link where it has one', () => {
    const removed = {
      password: true,
      passkeys: ['Laptop'],
      twoFactor: true,
      recoveryCodes: 8,
      personalAccessTokens: ['CI'],
      sessions: 2,
    }
    const kinds: AuthMailLike[] = [
      RESET,
      { kind: 'verify-email', to: 'a@x.test', url: LINK },
      { kind: 'email-link', to: 'a@x.test', url: LINK },
      { kind: 'team-invitation', to: 'a@x.test', url: LINK, teamName: 'Acme', role: 'member' },
      { kind: 'registration-attempt', to: 'a@x.test' },
      { kind: 'password-changed', to: 'a@x.test', via: 'system', removed },
      { kind: 'credentials-removed', to: 'a@x.test', removed },
    ]
    for (const mail of kinds) {
      const { subject, text } = authMailContent(mail)
      expect(subject, mail.kind).not.toBe('')
      if (mail.url !== undefined) expect(text, mail.kind).toContain(LINK)
    }
    expect(authMailContent(kinds[3] as AuthMailLike).subject).toContain('Acme')
    const changed = authMailContent(kinds[5] as AuthMailLike).text
    expect(changed).toContain('by an administrator')
    expect(changed).toContain('API tokens revoked: CI.')
  })
})
