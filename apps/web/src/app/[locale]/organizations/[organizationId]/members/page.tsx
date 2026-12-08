import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { ActionButton } from '@/components/forms/action-button';
import { InviteForm } from '@/components/organizations/invite-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { resolveLocale } from '@/i18n/server';
import {
  changeMemberRole,
  createInvite,
  removeMember,
  revokeInvite,
} from '@/lib/organizations/actions';
import { loadInvites, loadMembers, loadOrganization } from '@/lib/organizations/server';

interface PageProps {
  params: Promise<{ locale: string; organizationId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const locale = await resolveLocale(params);
  const t = await getTranslations({ locale, namespace: 'organizations.members' });
  return { title: t('title') };
}

export default async function MembersPage({ params }: PageProps) {
  const locale = await resolveLocale(params);
  const { organizationId } = await params;
  const [organization, members, t, format] = await Promise.all([
    loadOrganization(locale, organizationId),
    loadMembers(locale, organizationId),
    getTranslations('organizations'),
    getFormatter(),
  ]);
  const isOwner = organization.role === 'owner';
  const invites = isOwner ? await loadInvites(locale, organizationId) : [];
  const nameOf = (name: string | null) => name ?? t('members.unnamed');

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t('members.title')}</CardTitle>
          <CardDescription>{t('members.intro')}</CardDescription>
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
                        ({t('members.you')})
                      </span>
                    )}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {t(`roles.${member.role}`)} ·{' '}
                    {t('members.joined', {
                      date: format.dateTime(new Date(member.joinedAt), 'short'),
                    })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {isOwner && !member.isYou && (
                    <ActionButton
                      action={changeMemberRole.bind(
                        null,
                        locale,
                        organization.id,
                        member.userId,
                        member.role === 'member' ? 'owner' : 'member',
                      )}
                      variant="outline"
                      size="sm"
                    >
                      {member.role === 'member' ? t('members.makeOwner') : t('members.makeMember')}
                    </ActionButton>
                  )}
                  {isOwner && !member.isYou && (
                    <ActionButton
                      action={removeMember.bind(
                        null,
                        locale,
                        organization.id,
                        member.userId,
                        false,
                      )}
                      variant="ghost"
                      size="sm"
                      confirmMessage={t('members.removeConfirm', { name: nameOf(member.name) })}
                    >
                      {t('members.remove')}
                    </ActionButton>
                  )}
                  {member.isYou && (
                    <ActionButton
                      action={removeMember.bind(null, locale, organization.id, member.userId, true)}
                      variant="ghost"
                      size="sm"
                      confirmMessage={t('members.leaveConfirm')}
                    >
                      {t('members.leave')}
                    </ActionButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {isOwner && (
        <Card>
          <CardHeader>
            <CardTitle>{t('invites.title')}</CardTitle>
            <CardDescription>{t('invites.intro')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <InviteForm action={createInvite.bind(null, locale, organization.id)} />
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
                        {t(`roles.${invite.role}`)} ·{' '}
                        {t('invites.expires', {
                          date: format.dateTime(new Date(invite.expiresAt), 'short'),
                        })}
                      </span>
                      <ActionButton
                        action={revokeInvite.bind(null, locale, organization.id, invite.id)}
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
