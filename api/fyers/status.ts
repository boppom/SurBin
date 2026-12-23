import { handleFyersStatus, type HttpReqLike, type HttpResLike } from './_shared.js';

export default async function handler(req: HttpReqLike, res: HttpResLike) {
  await handleFyersStatus(req, res);
}
