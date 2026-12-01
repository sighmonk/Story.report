// Errors that sources raise for states the caller must turn into a message.
// Keeping them separate from the adapters avoids a circular import with the
// registry in ./index.js.

export class SourceError extends Error {
  constructor(message, code = 'source_error') {
    super(message);
    this.name = 'SourceError';
    this.code = code;
  }
}

export class MissingCredentialsError extends SourceError {
  constructor(message) {
    super(message, 'missing_credentials');
    this.name = 'MissingCredentialsError';
  }
}

export class UserNotFoundError extends SourceError {
  constructor(message) {
    super(message, 'user_not_found');
    this.name = 'UserNotFoundError';
  }
}
