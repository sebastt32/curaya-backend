import { HttpException } from '@nestjs/common';

/** Error codes of the API contract (docs/api-contract.md) with their HTTP status. */
export const ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  FILE_INVALID: 400,
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  SLOT_TAKEN: 409,
  ALREADY_REVIEWED: 409,
  PROFILE_EXISTS: 409,
  PROFILE_REQUIRED: 422,
  SLOT_UNAVAILABLE: 422,
  BOOKING_TRANSITION_INVALID: 422,
  REVIEW_NOT_ALLOWED: 422,
  CREDENTIAL_NOT_EDITABLE: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** Default Spanish (user-facing) message per code. */
export const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Los datos enviados no son válidos',
  FILE_INVALID: 'El archivo no es válido. Usa PDF, JPEG o PNG de máximo 5 MB',
  UNAUTHORIZED: 'Debes iniciar sesión',
  INVALID_CREDENTIALS: 'Correo o contraseña incorrectos',
  FORBIDDEN: 'No tienes permiso para realizar esta acción',
  NOT_FOUND: 'Recurso no encontrado',
  EMAIL_TAKEN: 'Ya existe una cuenta con este correo',
  SLOT_TAKEN: 'Ese horario acaba de ser reservado. Elige otro',
  ALREADY_REVIEWED: 'Ya calificaste esta reserva',
  PROFILE_EXISTS: 'Ya creaste tu perfil profesional',
  PROFILE_REQUIRED: 'Primero debes crear tu perfil profesional',
  SLOT_UNAVAILABLE: 'El horario elegido no está disponible',
  BOOKING_TRANSITION_INVALID: 'No es posible cambiar la reserva a ese estado',
  REVIEW_NOT_ALLOWED: 'Solo puedes calificar reservas completadas',
  CREDENTIAL_NOT_EDITABLE:
    'Solo puedes eliminar credenciales pendientes o rechazadas',
  RATE_LIMITED: 'Demasiadas solicitudes. Intenta de nuevo en un minuto',
  INTERNAL_ERROR: 'Ocurrió un error inesperado',
};

export type ErrorBody = {
  statusCode: number;
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
};

/** Business error carrying a contract error code. */
export class AppError extends HttpException {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string = DEFAULT_MESSAGES[code],
    details?: Record<string, unknown>,
  ) {
    const body: ErrorBody = { statusCode: ERROR_STATUS[code], code, message };
    if (details) body.details = details;
    super(body, ERROR_STATUS[code]);
    this.code = code;
    this.details = details;
  }

  toBody(): ErrorBody {
    return this.getResponse() as ErrorBody;
  }
}
