const { accessForSeller } = require('../services/moduleAccess');

/**
 * Middleware factory : vérifie que le vendeur authentifié a accès au module
 * (inclus dans son plan ou offert par l'admin, et pas coupé par l'admin).
 * Usage : router.use(requireModuleAccess('carnetCreances'))
 */
function requireModuleAccess(moduleKey) {
  return async (req, res, next) => {
    try {
      const sellerId = req.seller?._id || req.seller?.id || req.user?.id;
      if (!sellerId) {
        return res.status(401).json({ status: 'error', message: 'Non authentifié' });
      }

      const access = await accessForSeller(sellerId);
      if (!access) {
        return res.status(404).json({ status: 'error', message: 'Vendeur introuvable' });
      }

      if (!access.modules[moduleKey]) {
        const d = access.details[moduleKey] || {};
        const message = d.disabled
          ? "Ce module a été désactivé sur votre compte. Contactez l'équipe Ihambaobab."
          : `Ce module est disponible avec le plan ${d.requiredPlan || 'supérieur'}. Changez de plan pour y accéder.`;
        return res.status(403).json({
          status: 'module_locked',
          message,
          module: moduleKey,
          planType: access.planType,
          requiredPlan: d.disabled ? null : d.requiredPlan,
        });
      }

      next();
    } catch (err) {
      return res.status(500).json({ status: 'error', message: err.message });
    }
  };
}

module.exports = requireModuleAccess;
