export class DomainValidationError extends Error {
  readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

export class RateLimitExceededError extends Error {
  readonly statusCode = 429;

  constructor(message: string) {
    super(message);
    this.name = 'RateLimitExceededError';
  }
}

export class UnauthorizedError extends Error {
  readonly statusCode = 401;

  constructor(message = 'Sign in with Google to use this feature.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}
