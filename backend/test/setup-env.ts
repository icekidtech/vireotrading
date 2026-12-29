// Runs before any test file is imported: the app validates its environment at import time.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgres://not-used-in-tests';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.APP_URL = 'http://localhost:3000';
process.env.ADMIN_URL = 'http://localhost:3100';
// Email is "configured" in tests, but the Resend client is replaced by a recording double (see create-app.ts).
process.env.RESEND_API_KEY = 're_test_not_a_real_key';
process.env.EMAIL_FROM = 'Vireo Trading <no-reply@test.example>';
process.env.REDIS_URL = 'redis://localhost:6379'; // never contacted in tests: the cache is replaced (see create-app.ts)
