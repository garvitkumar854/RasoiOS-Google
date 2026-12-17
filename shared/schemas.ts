import { z } from 'zod';
import { STAFF_ROLES } from './rbac.js';

/** Input rules for accounts. Everything else is checked by the database itself. */
const person = {
  full_name: z.string().trim().min(2, 'Enter the full name.').max(100),
  email: z.email('Enter a valid email.').trim().toLowerCase().max(180),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{8,20}$/, 'Enter a valid phone number.'),
  password: z.string().min(8, 'Use at least 8 characters for the password.').max(72, 'Use at most 72 characters for the password.'),
};

export const registerSchema = z.object(person);

export const staffSchema = z.object({
  ...person,
  restaurant_id: z.uuid(),
  role: z.enum(STAFF_ROLES).exclude(['OWNER']),
});
