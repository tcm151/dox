export class AccountManager {
    static async deleteAccount(userId: string, password: string, confirmation: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                LET $deleted = user:deleted;
                LET $account = (SELECT * FROM ONLY account WHERE user = $user LIMIT 1);
                IF $user = $deleted OR $account = NONE {
                    fn::http(404, "Account not found.");
                };
                IF $confirmation != $user.name {
                    fn::http(400, "The confirmation does not match your username.");
                };
                IF !crypto::argon2::compare($account.password, $password) {
                    fn::http(403, "The current password is incorrect.");
                };

                LET $unresolvedCheckout = (
                    SELECT VALUE id FROM ONLY checkout
                    WHERE user = $user
                        AND (
                            status IN ["creating", "open"]
                            OR (
                                mode = "payment"
                                AND status = "complete"
                                AND array::any(items, |$item| $item.type = "tokens" AND $item.status = "pending")
                            )
                            OR (
                                mode = "subscription"
                                AND reservation = "membership"
                                AND status = "complete"
                                AND id NOT IN (SELECT VALUE checkout FROM subscription)
                            )
                        )
                    LIMIT 1
                );
                LET $unresolvedSubscription = (
                    SELECT VALUE id FROM ONLY subscription
                    WHERE checkout.user = $user
                        AND status IN ["pending", "active", "overdue"]
                    LIMIT 1
                );
                LET $pendingInvoice = (
                    SELECT VALUE id FROM ONLY subscriptionInvoice
                    WHERE subscription.checkout.user = $user
                        AND status = "pending"
                    LIMIT 1
                );
                LET $pendingBenefit = (
                    SELECT VALUE id FROM ONLY subscriptionBenefit
                    WHERE invoice.subscription.checkout.user = $user
                        AND status = "pending"
                    LIMIT 1
                );
                LET $unresolvedPaymentAdjustment = (
                    SELECT VALUE id FROM ONLY paymentAdjustment
                    WHERE status IN ["pending", "review"]
                        AND (
                            (record::tb(target) = "checkout" AND target.user = $user)
                            OR (record::tb(target) = "subscriptionInvoice" AND target.subscription.checkout.user = $user)
                            OR (record::tb(target) = "subscription" AND target.checkout.user = $user)
                        )
                    LIMIT 1
                );
                IF $unresolvedCheckout != NONE OR $unresolvedSubscription != NONE OR $pendingInvoice != NONE OR $pendingBenefit != NONE OR $unresolvedPaymentAdjustment != NONE {
                    fn::http(409, "Resolve all pending payment activity before deleting or wiping this account.");
                };
                UPDATE checkout SET user = $deleted WHERE user = $user;

                DELETE draft WHERE user = $user;
                UPDATE post SET user = $deleted WHERE user = $user;
                UPDATE comment SET user = $deleted WHERE user = $user;
                UPDATE thread SET user = $deleted WHERE user = $user;
                UPDATE gallery SET user = $deleted WHERE user = $user;
                UPDATE media SET user = $deleted WHERE user = $user;
                UPDATE recording SET user = $deleted WHERE user = $user;

                UPDATE report SET complaints = array::map(complaints, |$entry| object::extend($entry, {
                    user: IF $entry.user = $user THEN $deleted ELSE $entry.user END
                }))
                WHERE array::any(complaints, |$entry| $entry.user = $user);
                UPDATE report SET history = array::map(history, |$entry| object::extend($entry, {
                    user: IF $entry.user = $user THEN $deleted ELSE $entry.user END
                }))
                WHERE array::any(history, |$entry| $entry.user = $user);

                UPDATE report SET moderator = $deleted WHERE moderator = $user;
                UPDATE moderatorLog SET actor = $deleted WHERE actor = $user;
                UPDATE topic SET moderators -= $user WHERE moderators CONTAINS $user;
                UPDATE userSettings SET
                    content.filters.muted = array::difference(content.filters.muted, [$user]),
                    content.filters.blocked = array::difference(content.filters.blocked, [$user])
                WHERE content.filters.muted CONTAINS $user
                    OR content.filters.blocked CONTAINS $user;
                DELETE moderationRequest WHERE user = $user;
                UPDATE pin SET user = $deleted WHERE user = $user;
                DELETE notification WHERE recipient = $user OR context = $user;
                DELETE feedback WHERE user = $user;
                DELETE developerQuery WHERE user = $user;
                DELETE error WHERE user = $user;
                DELETE accountConfirmation WHERE account = $account.id;
                DELETE passwordReset WHERE account = $account.id;
                DELETE scheduledEmail WHERE recipient = $account.email;
                DELETE session WHERE account = $account.id;
                DELETE userSettings WHERE user = $user;
                DELETE $account;
                DELETE $user;
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addParameter("password", password)
            .addParameter("confirmation", confirmation)
            .execute()
    }

    static async wipeAccount(userId: string, password: string, confirmation: string): Promise<void> {
        await new DatabaseQuery()
            .addSql(`
                LET $deleted = user:deleted;
                LET $account = (SELECT * FROM ONLY account WHERE user = $user LIMIT 1);
                IF $user = $deleted OR $account = NONE {
                    fn::http(404, "Account not found.");
                };
                IF $confirmation != $user.name {
                    fn::http(400, "The confirmation does not match your username.");
                };
                IF !crypto::argon2::compare($account.password, $password) {
                    fn::http(403, "The current password is incorrect.");
                };

                LET $unresolvedCheckout = (
                    SELECT VALUE id FROM ONLY checkout
                    WHERE user = $user
                        AND (
                            status IN ["creating", "open"]
                            OR (
                                mode = "payment"
                                AND status = "complete"
                                AND array::any(items, |$item| $item.type = "tokens" AND $item.status = "pending")
                            )
                            OR (
                                mode = "subscription"
                                AND reservation = "membership"
                                AND status = "complete"
                                AND id NOT IN (SELECT VALUE checkout FROM subscription)
                            )
                        )
                    LIMIT 1
                );
                LET $unresolvedSubscription = (
                    SELECT VALUE id FROM ONLY subscription
                    WHERE checkout.user = $user
                        AND status IN ["pending", "active", "overdue"]
                    LIMIT 1
                );
                LET $pendingInvoice = (
                    SELECT VALUE id FROM ONLY subscriptionInvoice
                    WHERE subscription.checkout.user = $user
                        AND status = "pending"
                    LIMIT 1
                );
                LET $pendingBenefit = (
                    SELECT VALUE id FROM ONLY subscriptionBenefit
                    WHERE invoice.subscription.checkout.user = $user
                        AND status = "pending"
                    LIMIT 1
                );
                LET $unresolvedPaymentAdjustment = (
                    SELECT VALUE id FROM ONLY paymentAdjustment
                    WHERE status IN ["pending", "review"]
                        AND (
                            (record::tb(target) = "checkout" AND target.user = $user)
                            OR (record::tb(target) = "subscriptionInvoice" AND target.subscription.checkout.user = $user)
                            OR (record::tb(target) = "subscription" AND target.checkout.user = $user)
                        )
                    LIMIT 1
                );
                IF $unresolvedCheckout != NONE OR $unresolvedSubscription != NONE OR $pendingInvoice != NONE OR $pendingBenefit != NONE OR $unresolvedPaymentAdjustment != NONE {
                    fn::http(409, "Resolve all pending payment activity before deleting or wiping this account.");
                };
                UPDATE checkout SET user = $deleted WHERE user = $user;

                DELETE draft WHERE user = $user;

                LET $comments = (SELECT VALUE id FROM comment WHERE user = $user ORDER BY time DESC);
                FOR $comment IN $comments {
                    LET $replies = (SELECT VALUE id FROM comment WHERE replyTo = $comment);
                    IF $replies.len() > 0 {
                        UPDATE $comment SET
                            user = $deleted,
                            content = "[deleted]",
                            status = "deleted";
                    }
                    ELSE {
                        DELETE report WHERE subject = $comment;
                        DELETE $comment;
                    };
                };

                LET $threads = (SELECT VALUE id FROM thread WHERE user = $user ORDER BY time DESC);
                FOR $thread IN $threads {
                    LET $replies = (SELECT VALUE id FROM thread WHERE replyTo = $thread);
                    LET $quotes = (SELECT VALUE id FROM thread WHERE quote = $thread);
                    IF $replies.len() > 0 OR $quotes.len() > 0 {
                        UPDATE $thread SET
                            user = $deleted,
                            content = "[deleted]",
                            status = "deleted",
                            topics = [],
                            images = [];
                    }
                    ELSE {
                        DELETE report WHERE subject = $thread;
                        DELETE $thread;
                    };
                };

                LET $posts = (SELECT VALUE id FROM post WHERE user = $user ORDER BY time DESC);
                FOR $post IN $posts {
                    LET $commentsOnPost = (SELECT VALUE id FROM comment WHERE context = $post);
                    LET $replies = (SELECT VALUE id FROM post WHERE replyTo = $post);
                    IF $commentsOnPost.len() > 0 OR $replies.len() > 0 {
                        UPDATE $post SET
                            user = $deleted,
                            title = "[deleted]",
                            content = "[deleted]",
                            status = "deleted",
                            topics = [],
                            images = [];
                    }
                    ELSE {
                        DELETE report WHERE subject = $post;
                        DELETE $post;
                    };
                };

                LET $galleries = (SELECT VALUE id FROM gallery WHERE user = $user);
                FOR $gallery IN $galleries {
                    LET $commentsOnGallery = (SELECT VALUE id FROM comment WHERE context = $gallery);
                    IF $commentsOnGallery.len() > 0 {
                        UPDATE $gallery SET
                            user = $deleted,
                            description = "[deleted]",
                            status = "deleted",
                            topics = [],
                            images = [];
                    }
                    ELSE {
                        DELETE report WHERE subject = $gallery;
                        DELETE $gallery;
                    };
                };

                FOR $image IN (SELECT VALUE id FROM media WHERE user = $user AND category = "image") {
                    LET $usages = (
                        SELECT VALUE id
                        FROM post, thread, draft, gallery
                        WHERE images CONTAINS $image
                    );
                    IF $usages.len() > 0 {
                        UPDATE $image SET user = $deleted;
                    }
                    ELSE {
                        CREATE type::record("mediaTrash", $image.id) SET
                            type = "image",
                            extension = $image.type;
                        DELETE $image;
                    };
                };
                FOR $recording IN (SELECT VALUE id FROM recording WHERE user = $user) {
                    DELETE report WHERE subject = $recording;
                    DELETE $recording;
                };
                FOR $audioMedia IN (SELECT VALUE id FROM media WHERE user = $user AND category = "audio") {
                    CREATE type::record("mediaTrash", $audioMedia.id) SET
                        type = "audio",
                        extension = $audioMedia.type;
                    DELETE $audioMedia;
                };

                UPDATE report SET complaints = array::map(complaints, |$entry| object::extend($entry, {
                    user: IF $entry.user = $user THEN $deleted ELSE $entry.user END
                }))
                WHERE array::any(complaints, |$entry| $entry.user = $user);
                UPDATE report SET history = array::map(history, |$entry| object::extend($entry, {
                    user: IF $entry.user = $user THEN $deleted ELSE $entry.user END
                }))
                WHERE array::any(history, |$entry| $entry.user = $user);

                UPDATE report SET moderator = $deleted WHERE moderator = $user;
                UPDATE moderatorLog SET actor = $deleted WHERE actor = $user;
                UPDATE topic SET moderators -= $user WHERE moderators CONTAINS $user;
                UPDATE userSettings SET
                    content.filters.muted = array::difference(content.filters.muted, [$user]),
                    content.filters.blocked = array::difference(content.filters.blocked, [$user])
                WHERE content.filters.muted CONTAINS $user
                    OR content.filters.blocked CONTAINS $user;
                DELETE moderationRequest WHERE user = $user;
                UPDATE pin SET user = $deleted WHERE user = $user;
                DELETE notification WHERE recipient = $user OR context = $user;
                DELETE feedback WHERE user = $user;
                DELETE developerQuery WHERE user = $user;
                DELETE error WHERE user = $user;
                DELETE accountConfirmation WHERE account = $account.id;
                DELETE passwordReset WHERE account = $account.id;
                DELETE scheduledEmail WHERE recipient = $account.email;
                DELETE session WHERE account = $account.id;
                DELETE userSettings WHERE user = $user;
                DELETE $account;
                DELETE $user;
            `)
            .addTransaction()
            .addRecord("user", userId)
            .addParameter("password", password)
            .addParameter("confirmation", confirmation)
            .execute()
    }
}
