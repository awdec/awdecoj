import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, ArrowRight, FilePlus2, KeyRound, RotateCcw, ShieldCheck } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import { canAccessAdmin, visibleAdminDestinations } from "@/features/admin/navigation";
import { useAuth } from "@/features/auth/use-auth";
import { ENTRY_EASE, getEntryInitial, getStaggerDelay } from "@/lib/motion-preferences";

export const Route = createFileRoute("/admin/")({
  component: AdminIndexPage,
});

const destinationIcons = {
  problems: FilePlus2,
  rejudge: RotateCcw,
  system: Activity,
  invitations: KeyRound,
};

function AdminIndexPage() {
  const { isAdmin, canManageProblems } = useAuth();
  const reduceMotion = useReducedMotion();
  const roles = { isAdmin, canManageProblems };
  const destinations = visibleAdminDestinations(roles);

  if (!canAccessAdmin(roles)) {
    return (
      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0, y: 6 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: ENTRY_EASE }}
        className="py-12 text-center text-destructive"
      >
        权限不足
      </motion.div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <motion.span
            initial={getEntryInitial(reduceMotion, { opacity: 0, scale: 0.88 })}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.26, ease: ENTRY_EASE }}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          >
            <ShieldCheck className="size-5" aria-hidden="true" />
          </motion.span>
          <motion.div
            initial={getEntryInitial(reduceMotion, { opacity: 0, x: -10 })}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.28, delay: reduceMotion ? 0 : 0.04, ease: ENTRY_EASE }}
          >
            <h1 className="text-2xl font-semibold">管理后台</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              管理题目、重判、判题队列与注册邀请；仅显示当前账号有权限的功能。
            </p>
          </motion.div>
        </div>
        <motion.div
          aria-hidden="true"
          initial={getEntryInitial(reduceMotion, { scaleX: 0 })}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.42, delay: reduceMotion ? 0 : 0.06, ease: ENTRY_EASE }}
          className="h-px origin-left bg-gradient-to-r from-primary/45 via-border to-transparent"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {destinations.map((destination, index) => {
          const Icon = destinationIcons[destination.id];
          return (
            <motion.div
              key={destination.id}
              initial={getEntryInitial(reduceMotion, { opacity: 0, y: 14, scale: 0.985 })}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              whileTap={reduceMotion ? undefined : { scale: 0.99 }}
              transition={{
                duration: 0.28,
                delay: getStaggerDelay(reduceMotion, index, 0.055, 0.08),
                ease: ENTRY_EASE,
              }}
            >
              <Link
                to={destination.to}
                aria-label={destination.label}
                className="group flex h-full min-h-44 flex-col rounded-xl border border-border/80 bg-card p-5 text-card-foreground shadow-sm outline-none transition-colors hover:border-primary/45 hover:bg-accent/35 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <div className="flex items-center justify-between">
                  <span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <ArrowRight
                    className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </div>
                <h2 className="mt-5 text-lg font-semibold">{destination.label}</h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {destination.description}
                </p>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
