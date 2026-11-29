def dispatch_bill_email(recipient_email: str, bill_id: int, total_amount: str, is_paid: bool) -> None:
    print(
        f"[BILL EMAILED] To={recipient_email} | BillID={bill_id} | "
        f"Total={total_amount} | Paid={is_paid}"
    )