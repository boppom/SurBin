import { handleFyersCallback, type HttpReqLike, type HttpResLike } from './_shared.js';

export default async function handler(req: HttpReqLike, res: HttpResLike) {
  await handleFyersCallback(req, res);
}
