"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { OrderFormClient } from "@/components/OrderFormClient";
import type { CustomerOrder } from "@/server/types";

export default function EditOrderPage() {
  const params = useParams();
  const id = String(params.id || "");
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/orders/${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setOrder(data))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return <div className="text-sm text-muted py-12">Loading order...</div>;
  }
  if (!order) {
    return <div className="text-sm text-terracotta py-12">Order not found.</div>;
  }
  return <OrderFormClient existingOrder={order} />;
}
