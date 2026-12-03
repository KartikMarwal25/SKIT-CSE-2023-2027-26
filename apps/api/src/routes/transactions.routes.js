import { Router } from 'express';
import { transactionHashParamSchema } from '@securecred/shared';
import { getTransactionStatus } from '../services/transactionStatusService.js';
import { AppError } from '../lib/errors.js';

/**
 * L1. A single read endpoint over the transaction-status tracking added this
 * week (tx.repo.js / transactionStatusService.js) — see that service's own
 * header comment for what this can and can't find yet.
 */
export function createTransactionsRouter() {
  const router = Router();

  router.get('/:transactionHash', async (req, res, next) => {
    const paramResult = transactionHashParamSchema.safeParse(req.params);
    if (!paramResult.success) {
      next(new AppError('E_VALIDATION', 'That is not a valid transaction hash.'));
      return;
    }

    try {
      const status = await getTransactionStatus(paramResult.data.transactionHash);
      res.status(200).json(status);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
