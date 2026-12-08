export const getCouponDiscount = (coupon, { subTotal, orderType }) => {
  const total = Number(subTotal);
  const now = new Date();

  if (!Number.isFinite(total) || total < 0) {
    return { error: "Valid order subtotal is required" };
  }

  if (!coupon?.isActive || now < new Date(coupon.startDate) || now > new Date(coupon.expiryDate)) {
    return { error: "This coupon is not currently active" };
  }

  if (coupon.firstOrderOnly) {
    return { error: "This coupon requires first-order eligibility verification" };
  }

  if (coupon.usageLimit !== null && coupon.usageLimit !== undefined && coupon.usedCount >= coupon.usageLimit) {
    return { error: "This coupon has reached its usage limit" };
  }

  const applicableType = orderType === "DINE_IN" ? "dine_in" : "delivery";
  const applicableTo = coupon.applicableTo || "all";
  if (applicableTo !== "all" && applicableTo !== applicableType) {
    return { error: "This coupon is not valid for this order type" };
  }

  if (total < Number(coupon.minOrderAmount || 0)) {
    return { error: `Minimum order amount for this coupon is ₹${Number(coupon.minOrderAmount || 0).toFixed(2)}` };
  }

  let discountAmount = 0;
  if (coupon.discountType === "percentage") {
    discountAmount = total * Number(coupon.discountValue) / 100;
  } else if (coupon.discountType === "fixed") {
    discountAmount = Number(coupon.discountValue);
  } else if (coupon.discountType === "slab") {
    const slab = [...(coupon.discountSlabs || [])]
      .filter((entry) => total >= Number(entry.minOrderAmount))
      .sort((a, b) => Number(b.minOrderAmount) - Number(a.minOrderAmount))[0];

    if (!slab) {
      return { error: "Your order does not meet the minimum for this coupon" };
    }

    discountAmount = Number(slab.discountAmount);
  }

  if (coupon.maxDiscountAmount !== null && coupon.maxDiscountAmount !== undefined) {
    discountAmount = Math.min(discountAmount, Number(coupon.maxDiscountAmount));
  }

  discountAmount = Math.round(Math.min(discountAmount, total) * 100) / 100;
  return { discountAmount };
};
