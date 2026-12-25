import {
  commands,
  checkIns,
  type CommandType,
  type CheckInType,
} from './mdm-catalog.js'
export * from './mdm-catalog.js'
export type Dictionary = Record<string, unknown>
/** Returns a plist dictionary. Supply bytes for data values and use a plist encoder. */
export function command<T extends CommandType>(
  uuid: string,
  type: T,
  fields: Dictionary = {},
) {
  if (
    !uuid.trim() ||
    !commands.includes(type) ||
    Object.hasOwn(fields, 'RequestType')
  )
    throw new TypeError('Invalid MDM command')
  return { CommandUUID: uuid, Command: { ...fields, RequestType: type } }
}
export function checkIn(message: Dictionary): CheckInType {
  const type = message.MessageType as CheckInType
  if (!checkIns.includes(type)) throw new TypeError('Unknown MDM check-in')
  return type
}
export const statuses = Object.freeze([
  'Idle',
  'Acknowledged',
  'Error',
  'CommandFormatError',
  'NotNow',
] as const)
export type Status = (typeof statuses)[number]
/** Pass the expected UUID when processing a command receipt. */
export function result(message: Dictionary, expected?: string): Status {
  const status = message.Status as Status
  const uuid = message.CommandUUID
  if (
    !statuses.includes(status) ||
    (status !== 'Idle' && (typeof uuid !== 'string' || !uuid.trim())) ||
    (expected !== undefined && (status === 'Idle' || uuid !== expected))
  )
    throw new TypeError('Invalid or mismatched MDM response')
  return status
}

export * from './plist.js'
import { encodePlist, type Plist } from './plist.js'
/** Validate and encode a command dictionary, preserving byte and field order. */
export function encodeCommand(
  uuid: string,
  fields: Record<string, Plist>,
): string {
  if (!uuid.trim() || !commands.includes(fields.RequestType as CommandType))
    throw new TypeError('Invalid MDM command')
  return encodePlist({ CommandUUID: uuid, Command: fields })
}
export function isCheckInType(value: unknown): value is CheckInType {
  return typeof value === 'string' && checkIns.includes(value as CheckInType)
}
export function isStatus(value: unknown): value is Status {
  return typeof value === 'string' && statuses.includes(value as Status)
}
