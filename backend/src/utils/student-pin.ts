import { createHmac, randomInt } from 'crypto'
import { env } from '../config/env'
import { Student } from '../models/Student'

// The primary key is independent of JWT signing. During migration, retain the
// original lookup key ONLY for verifying legacy records; never change their PIN.
const digest = (pin: string, key: string) =>
  createHmac('sha256', key).update(`talkora-student-pin:v1:${pin}`).digest('hex')

const legacyLookupKey = () => process.env.PIN_LOOKUP_LEGACY_SECRET || process.env.JWT_SECRET || env.jwtSecret
export const pinLookup = (pin: string) => digest(pin, process.env.PIN_LOOKUP_SECRET || legacyLookupKey())
export const pinLookupKeyVersion = () => process.env.PIN_LOOKUP_SECRET ? 'primary' : 'legacy'
export const pinLookupCandidates = (pin: string) => [...new Set([
  pinLookup(pin),
  digest(pin, legacyLookupKey()),
])]

export async function newUniquePin(): Promise<{ pin: string; digest: string }> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const pin = String(randomInt(0, 100000)).padStart(5, '0')
    // Reserve both generations of lookup keys, including inactive accounts.
    if (!(await Student.exists({ pinLookup: { $in: pinLookupCandidates(pin) } }))) {
      return { pin, digest: pinLookup(pin) }
    }
  }
  throw new Error('Could not allocate a unique student PIN')
}
