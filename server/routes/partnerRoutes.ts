import type { Express, NextFunction, Request, Response } from 'express';
import type { PartnerAuthSession, PartnerListingService } from '../listings.ts';
import type { BookingSecurityService } from '../security.ts';

interface AuthedRequest extends Request {
  partnerSession?: PartnerAuthSession;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/** Register organizer/admin auth routes, partner catalog CRUD, and payment ledger endpoints. */
export function registerPartnerRoutes(params: {
  app: Express;
  listingService: PartnerListingService;
  securityService?: BookingSecurityService;
  authRateLimit: (req: Request, res: Response, next: NextFunction) => void;
}): void {
  const { app, listingService, securityService, authRateLimit } = params;

  function requirePartnerAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const session = listingService.verifyAuthToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ ok: false, error: 'Authentication required. Please sign in.' });
      return;
    }
    req.partnerSession = session;
    next();
  }

  app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
    res.json({ ok: true, ...listingService.getAdminAuthStatus() });
  });

  app.post('/api/admin/auth/claim', authRateLimit, async (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = listingService.claimFirstRunAdmin(passcode);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await listingService.flushToStorage();
    res.status(201).json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/admin/auth/login', authRateLimit, (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = listingService.loginAdmin(passcode);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/partner/register', authRateLimit, async (req: Request, res: Response) => {
    const result = listingService.registerPartner({
      organizationName:
        typeof req.body?.organizationName === 'string' ? req.body.organizationName : '',
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      password: typeof req.body?.password === 'string' ? req.body.password : '',
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    await listingService.flushToStorage();
    res.status(201).json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/partner/login', authRateLimit, (req: Request, res: Response) => {
    const result = listingService.loginPartner({
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      password: typeof req.body?.password === 'string' ? req.body.password : '',
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, session: result.session });
  });

  app.post('/api/partner/quick-access', authRateLimit, (req: Request, res: Response) => {
    const orgName =
      isPlainObject(req.body) && typeof req.body.organizationName === 'string'
        ? req.body.organizationName
        : '';
    const result = listingService.quickPartnerAccess(orgName);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token, session: result.session });
  });

  app.get('/api/partner/listings', requirePartnerAuth, (req: AuthedRequest, res: Response) => {
    const session = req.partnerSession!;
    const listings = listingService.getManagedListings(session);
    res.json({ ok: true, listings, events: listingService.getPublicCatalog() });
  });

  app.get('/api/partner/payments', requirePartnerAuth, (req: AuthedRequest, res: Response) => {
    const session = req.partnerSession!;
    if (!securityService) {
      res.status(503).json({ ok: false, error: 'Payment ledger service unavailable.' });
      return;
    }
    const managedVenues = listingService.getManagedListings(session);
    const managedVenueIds = new Set(managedVenues.map((v) => v.venueId));
    const ledger = securityService.getPartnerPayments(managedVenueIds, session.role === 'admin');
    const paymentCfg = securityService.getPublicPaymentConfig();
    res.json({
      ok: true,
      mode: paymentCfg.mode,
      razorpayConfigured: paymentCfg.razorpayConfigured,
      summary: ledger.summary,
      transactions: ledger.transactions,
    });
  });

  app.post(
    '/api/partner/listings',
    requirePartnerAuth,
    async (req: AuthedRequest, res: Response) => {
      const session = req.partnerSession!;
      const result = listingService.createListing(session, req.body);
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      await listingService.flushToStorage();
      res.status(201).json({
        ok: true,
        listing: result.listing,
        eventId: result.eventId,
        events: listingService.getPublicCatalog(),
      });
    }
  );

  app.patch(
    '/api/partner/listings/:venueId',
    requirePartnerAuth,
    async (req: AuthedRequest, res: Response) => {
      const session = req.partnerSession!;
      const result = listingService.updateListing(
        session,
        String(req.params.venueId || ''),
        req.body
      );
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      await listingService.flushToStorage();
      res.json({
        ok: true,
        listing: result.listing,
        events: listingService.getPublicCatalog(),
      });
    }
  );

  app.delete(
    '/api/partner/listings/:venueId',
    requirePartnerAuth,
    async (req: AuthedRequest, res: Response) => {
      const session = req.partnerSession!;
      const result = listingService.deleteListing(session, String(req.params.venueId || ''));
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      await listingService.flushToStorage();
      res.json({ ok: true, events: listingService.getPublicCatalog() });
    }
  );
}
