import { useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { useCreateGroup } from '../../hooks/useGroups.js';
import { groupSchema } from '../../lib/validation.js';
import { showRequestError } from '../../lib/formErrors.js';
import { Modal } from '../ui/Modal.jsx';
import { Input } from '../ui/Field.jsx';
import { Button } from '../ui/Button.jsx';

export function CreateGroupModal({ open, onClose }) {
  const navigate = useNavigate();
  const createGroup = useCreateGroup();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(groupSchema), defaultValues: { name: '', description: '' } });

  async function onSubmit(values) {
    try {
      const { group } = await createGroup.mutateAsync(values);
      toast.success(`Created “${group.name}”`);
      onClose();
      navigate(`/groups/${group._id}/members`);
    } catch (error) {
      showRequestError(error, setError, ['name', 'description']);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New group"
      description="A trip, a flat, a team: anyone you share costs with."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-group-form" loading={createGroup.isPending}>
            Create group
          </Button>
        </>
      }
    >
      <form
        id="create-group-form"
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <Input
          label="Group name"
          placeholder="Goa trip"
          data-autofocus
          error={errors.name?.message}
          {...register('name')}
        />
        <Input
          label="Description (optional)"
          placeholder="Dec 20–24"
          error={errors.description?.message}
          {...register('description')}
        />
      </form>
    </Modal>
  );
}
