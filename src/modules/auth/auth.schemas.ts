import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(150)
  .pipe(z.email({ error: 'Correo electrónico no válido' }));

export const passwordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(72, 'La contraseña debe tener máximo 72 caracteres')
  .regex(/[A-Za-z]/, 'La contraseña debe tener al menos una letra')
  .regex(/\d/, 'La contraseña debe tener al menos un número');

export const personNameSchema = z.string().trim().min(1).max(80);

/** E.164, e.g. +573001234567. */
export const phoneE164Schema = z
  .string()
  .trim()
  .regex(
    /^\+[1-9]\d{7,14}$/,
    'El teléfono debe estar en formato internacional, p. ej. +573001234567',
  );

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: personNameSchema,
  lastName: personNameSchema,
  role: z.enum(['client', 'professional'], {
    error: 'El rol debe ser client o professional',
  }),
  phoneWhatsapp: phoneE164Schema.optional(),
  whatsappOptIn: z.boolean(),
  dataConsent: z.literal(true, {
    error: 'Debes aceptar el tratamiento de datos personales',
  }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(150),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });
