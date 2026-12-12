import type { Metadata } from "next";
import AdminLanding from "@/components/AdminLanding";

export const metadata: Metadata = {
  title: "JDJS University — Admin Console",
  description:
    "Administrator sign in, registration, inventory control, and borrow request management for the JDJS University Equipment Borrowing System.",
};

export default function AdminPage() {
  return <AdminLanding />;
}
