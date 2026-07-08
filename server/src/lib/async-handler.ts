import type { NextFunction, Request, RequestHandler, Response } from "express";

// Express 4 does not catch a rejected promise from an async route handler —
// if one throws (a database error, for instance), the request just hangs or
// crashes the invocation without ever reaching errorHandler, instead of
// returning a proper logged 500. Wrapping every route with this forwards
// any rejection to next(err) so it's handled uniformly and actually logged.
export function asyncHandler<Req extends Request = Request>(
  fn: (req: Req, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as Req, res, next)).catch(next);
  };
}
