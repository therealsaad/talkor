import nodemailer from 'nodemailer'
import { env } from '../config/env'
import { ApiError } from '../utils/ApiError'

export const TeacherInvitationEmailService = {
  assertConfigured() {
    if (!env.smtpHost || !env.smtpFrom || !Number.isInteger(env.smtpPort) || env.smtpPort < 1) {
      throw ApiError.provider('Teacher invitation email is not configured')
    }

    if (!!env.smtpUser !== !!env.smtpPassword) throw ApiError.provider('Teacher invitation email credentials are incomplete')
  },

  async send(input: { name: string; email: string; activationUrl: string }) {
    TeacherInvitationEmailService.assertConfigured()
    const transport = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      ...(env.smtpUser && env.smtpPassword
        ? { auth: { user: env.smtpUser, pass: env.smtpPassword } }
        : {}),
    })
    try {
      const result = await transport.sendMail({
        from: env.smtpFrom,
        to: input.email,
        subject: 'Set up your Talkora teacher account',
        text: `Hello ${input.name},\n\nUse this one-time link to set your Talkora teacher password. It expires in 24 hours:\n${input.activationUrl}\n\nIf you did not expect this invitation, contact your school administrator.`,
        html: `<p>Hello ${escapeHtml(input.name)},</p><p>Use this one-time link to set your Talkora teacher password. It expires in 24 hours:</p><p><a href="${escapeHtml(input.activationUrl)}">Activate teacher account</a></p><p>If you did not expect this invitation, contact your school administrator.</p>`,
      })
      if (!result.accepted.some(address => String(address).toLowerCase() === input.email.toLowerCase())) {
        throw ApiError.provider('The mail server did not accept this invitation')
      }
    } catch {
      throw ApiError.provider('Teacher invitation email could not be delivered')
    } finally {
      transport.close()
    }
  },
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}
