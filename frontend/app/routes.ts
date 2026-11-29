import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/schedule.tsx"),
  route("appointments", "routes/appointments.tsx"),
  route("treatment", "routes/treatment.tsx"),
  route("billing", "routes/billing.tsx"),
] satisfies RouteConfig;