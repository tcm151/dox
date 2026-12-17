BEGIN TRANSACTION;

-- Protect in-flight token checkouts and pending paid credits without blocking on wallet balances.
DEFINE FUNCTION OVERWRITE fn::assert_payment_capabilities_can_be_disabled($settings: record<appSettings>, $tokens: bool, $subscriptions: bool) -> bool {
    IF !record::exists($settings) {
        fn::http(404, "Application settings not found.");
    };

    IF $settings.tokens.enabled AND !$tokens {
        LET $outstandingTokenCheckout = (
            SELECT VALUE id
            FROM ONLY checkout
            WHERE mode = "payment"
            AND (
                (status IN ["creating", "open"] AND array::any(items, |$item| $item.type = "tokens"))
                OR (status = "complete" AND array::any(items, |$item| $item.type = "tokens" AND $item.status = "pending"))
            )
            LIMIT 1
        );
        IF $outstandingTokenCheckout != NONE {
            fn::http(409, "Resolve outstanding token checkouts and pending paid token credits before disabling token use.");
        };
    };

    IF $settings.payments.subscriptions.enabled AND !$subscriptions {
        LET $membershipCheckout = (
            SELECT VALUE id
            FROM ONLY checkout
            WHERE mode = "subscription"
            AND (
                (reservation = "membership" AND status IN ["creating", "open"])
                OR (status = "complete" AND id NOT IN (SELECT VALUE checkout FROM subscription))
            )
            LIMIT 1
        );
        LET $subscription = (
            SELECT VALUE id
            FROM ONLY subscription
            WHERE status IN ["pending", "active", "overdue"]
            LIMIT 1
        );

        IF $membershipCheckout != NONE OR $subscription != NONE {
            fn::http(409, "Subscriptions cannot be disabled while membership checkouts or memberships remain outstanding.");
        };
    };

    RETURN true;
};

-- Record the 2026.8.2 migration version.
UPSERT migration SET version = '2026.8.2', time = time::now()
WHERE version = '2026.8.2';
COMMIT;
