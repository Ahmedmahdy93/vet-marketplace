import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { SellerInviteForm } from '@/components/sellers/seller-invite-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import {
  changeMyMemberRole,
  inviteToMyTeam,
  removeMyMember,
  revokeMyInvite,
} from '@/lib/seller/actions';
import { canManage } from '@/lib/seller/forms';
import { loadMyInvites, loadMyMembers, loadMySeller } from '@/lib/seller/server';

interface PageProps {
  params: Promise<{ locale: string; sellerId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'seller.team' });
  return { title: t('title') };
}

/** Who runs the store; owners change roles, remove people and hand out invite codes. */
export default async function SellerTeamPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { sellerId } = await params;
  const [seller, members, t, roles, format] = await Promise.all([
    loadMySeller(locale, sellerId),
    loadMyMembers(locale, sellerId),
    getTranslations('seller'),
    getTranslations('organizations.roles'),
    getFormatter(),
  ]);
  const editable = canManage(seller);
  const invites = editable ? await loadMyInvites(locale, sellerId) : [];
  const nameOf = (name: string | null) => name ?? t('team.unnamed');

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('team.title')}</CardTitle>
          <CardDescription>
            {seller.status === 'closed' ? t('closed') : t('team.intro')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {members.map((member) => (
              <li
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-label">
                    {nameOf(member.name)}
                    {member.isYou && (
                      <span className="ms-2 text-caption text-muted-foreground">
                        ({t('team.you')})
                      </span>
                    )}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {roles(member.role)} ·{' '}
                    {t('team.joined', {
                      date: format.dateTime(new Date(member.joinedAt), 'short'),
                    })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {editable && !member.isYou && (
                    <ActionButton
                      action={changeMyMemberRole.bind(
                        null,
                        locale,
                        seller.id,
                        member.userId,
                        member.role === 'member' ? 'owner' : 'member',
                      )}
                      variant="outline"
                      size="sm"
                    >
                      {member.role === 'member' ? t('team.makeOwner') : t('team.makeMember')}
                    </ActionButton>
                  )}
                  {editable && !member.isYou && (
                    <ActionButton
                      action={removeMyMember.bind(null, locale, seller.id, member.userId, false)}
                      variant="ghost"
                      size="sm"
                      confirmMessage={t('team.removeConfirm', { name: nameOf(member.name) })}
                    >
                      {t('team.remove')}
                    </ActionButton>
                  )}
                  {member.isYou && seller.status !== 'closed' && (
                    <ActionButton
                      action={removeMyMember.bind(null, locale, seller.id, member.userId, true)}
                      variant="ghost"
                      size="sm"
                      confirmMessage={t('team.leaveConfirm')}
                    >
                      {t('team.leave')}
                    </ActionButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {editable && (
        <Card>
          <CardHeader>
            <CardTitle>{t('invites.title')}</CardTitle>
            <CardDescription>{t('invites.intro')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <SellerInviteForm
              defaultRole="member"
              action={inviteToMyTeam.bind(null, locale, seller.id)}
            />
            <div>
              <h3 className="text-label">{t('invites.open')}</h3>
              {invites.length === 0 ? (
                <p className="mt-2 text-body-sm text-muted-foreground">{t('invites.empty')}</p>
              ) : (
                <ul className="mt-2 divide-y">
                  {invites.map((invite) => (
                    <li
                      key={invite.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-body-sm"
                    >
                      <span>
                        {roles(invite.role)} ·{' '}
                        {t('invites.expires', {
                          date: format.dateTime(new Date(invite.expiresAt), 'short'),
                        })}
                      </span>
                      <ActionButton
                        action={revokeMyInvite.bind(null, locale, seller.id, invite.id)}
                        variant="ghost"
                        size="sm"
                        confirmMessage={t('invites.revokeConfirm')}
                      >
                        {t('invites.revoke')}
                      </ActionButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
