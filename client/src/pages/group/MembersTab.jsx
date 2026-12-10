import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Crown, Smartphone, UserPlus } from 'lucide-react';
import {
  useAddMember,
  useDeleteGroup,
  useRemoveMember,
  useUpdateGroup,
} from '../../hooks/useGroups.js';
import { emailField, groupSchema } from '../../lib/validation.js';
import { showRequestError } from '../../lib/formErrors.js';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Field.jsx';
import { Avatar, Badge, Card } from '../../components/ui/display.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';

function AddMemberForm({ groupId }) {
  const addMember = useAddMember(groupId);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(z.object({ email: emailField })),
    defaultValues: { email: '' },
  });

  async function onSubmit({ email }) {
    try {
      await addMember.mutateAsync(email);
      toast.success('Member added');
      reset();
    } catch (error) {
      // 404 (no account) and 409 (already a member) explain themselves best next to the field.
      if (error.status === 404 || error.status === 409) {
        setError('email', { type: 'server', message: error.message });
      } else {
        showRequestError(error, setError, ['email']);
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex items-start gap-2" noValidate>
      <div className="flex-1">
        <Input
          type="email"
          placeholder="friend@example.com"
          aria-label="Email of the person to add"
          error={errors.email?.message}
          {...register('email')}
        />
      </div>
      <Button type="submit" loading={addMember.isPending}>
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        Add
      </Button>
    </form>
  );
}

function GroupSettings({ group }) {
  const navigate = useNavigate();
  const updateGroup = useUpdateGroup(group._id);
  const deleteGroup = useDeleteGroup(group._id);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(groupSchema),
    defaultValues: { name: group.name, description: group.description },
  });

  async function onSubmit(values) {
    try {
      const { group: updated } = await updateGroup.mutateAsync(values);
      reset({ name: updated.name, description: updated.description });
      toast.success('Group updated');
    } catch (error) {
      showRequestError(error, setError, ['name', 'description']);
    }
  }

  async function handleDelete() {
    try {
      await deleteGroup.mutateAsync();
      toast.success(`Deleted “${group.name}”`);
      navigate('/', { replace: true });
    } catch (error) {
      toast.error(error.message);
      setConfirmingDelete(false);
    }
  }

  return (
    <section aria-labelledby="settings-heading" className="space-y-3">
      <h2
        id="settings-heading"
        className="text-sm font-semibold uppercase tracking-wide text-slate-500"
      >
        Group settings
      </h2>
      <Card className="p-4 sm:p-5">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Input label="Name" error={errors.name?.message} {...register('name')} />
          <Input
            label="Description"
            error={errors.description?.message}
            {...register('description')}
          />
          <div className="flex justify-end">
            <Button type="submit" loading={updateGroup.isPending} disabled={!isDirty}>
              Save
            </Button>
          </div>
        </form>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm sm:p-5">
        <div>
          <p className="text-sm font-medium text-slate-900">Delete this group</p>
          <p className="text-sm text-slate-500">Only possible once everyone is settled up.</p>
        </div>
        <Button variant="danger" onClick={() => setConfirmingDelete(true)}>
          Delete group
        </Button>
      </div>
      <ConfirmDialog
        open={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
        loading={deleteGroup.isPending}
        title={`Delete “${group.name}”?`}
        message="All expenses and payments in this group will be permanently deleted. This can’t be undone."
      />
    </section>
  );
}

export default function MembersTab() {
  const { group, members, currentUser, isOwner } = useOutletContext();
  const navigate = useNavigate();
  const removeMember = useRemoveMember(group._id);
  const [pendingRemoval, setPendingRemoval] = useState(null);
  const isSelfRemoval = pendingRemoval?._id === currentUser._id;

  async function confirmRemoval() {
    try {
      await removeMember.mutateAsync(pendingRemoval._id);
      if (isSelfRemoval) {
        toast.success(`You left “${group.name}”`);
        navigate('/', { replace: true });
      } else {
        toast.success(`${pendingRemoval.name} removed`);
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setPendingRemoval(null);
    }
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="members-heading" className="space-y-3">
        <h2
          id="members-heading"
          className="text-sm font-semibold uppercase tracking-wide text-slate-500"
        >
          {members.length} {members.length === 1 ? 'member' : 'members'}
        </h2>
        {isOwner && <AddMemberForm groupId={group._id} />}
        {isOwner && members.length === 1 && (
          <p className="text-sm text-slate-500">
            Add friends by the email they signed up with. They need a FairShare account first.
          </p>
        )}
        <Card>
          <ul className="divide-y divide-slate-100">
            {members.map((member) => {
              const isMe = member._id === currentUser._id;
              const canRemove = member.role !== 'owner' && (isOwner || isMe);
              return (
                <li key={member._id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <Avatar name={member.name} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className="truncate">
                        {member.name}
                        {isMe && ' (you)'}
                      </span>
                      {member.role === 'owner' && (
                        <Badge tone="amber">
                          <Crown className="mr-1 h-3 w-3" aria-hidden="true" />
                          Owner
                        </Badge>
                      )}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {member.email}
                      {member.upiId && (
                        <span className="ml-2 inline-flex items-center gap-1 text-brand-700">
                          <Smartphone className="h-3 w-3" aria-hidden="true" />
                          UPI ready
                        </span>
                      )}
                    </p>
                  </div>
                  {canRemove && (
                    <Button variant="ghost" size="sm" onClick={() => setPendingRemoval(member)}>
                      {isMe ? 'Leave' : 'Remove'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      </section>

      {isOwner && <GroupSettings group={group} />}

      <ConfirmDialog
        open={Boolean(pendingRemoval)}
        onClose={() => setPendingRemoval(null)}
        onConfirm={confirmRemoval}
        loading={removeMember.isPending}
        title={isSelfRemoval ? 'Leave this group?' : `Remove ${pendingRemoval?.name}?`}
        confirmLabel={isSelfRemoval ? 'Leave group' : 'Remove'}
        message={
          isSelfRemoval
            ? 'You can only leave once your balance in this group is settled.'
            : 'They can only be removed once their balance in this group is settled.'
        }
      />
    </div>
  );
}
