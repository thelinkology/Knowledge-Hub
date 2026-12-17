'use client'

import { Controller, FormProvider, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Button from '@/components/ui/Button'
import Input from '@/components/ui/Input'
import Tag from '@/components/ui/Tag'
import { Form, FormItem } from '@/components/ui/Form'
import { toastError, toastSuccess } from '@/components/ui/toast/toast'
import UserAvatar from '@/components/shared/UserAvatar'
import { SaveIcon } from '@/configs/icons.config'
import { apiUpdateProfile } from '@/services/users'
import { roleLabel, roleTagClass } from '@/@types/auth/Roles'
import { UpdateProfileSchema, type MyProfile, type UpdateProfileInput } from '@/@types/users/UserAccount'
import useSession from '@/utils/hooks/useSession'

interface ProfileDetailsProps {
    profile: MyProfile
    onSaved: (profile: MyProfile) => void
}

/** My profile → Profile: who you are (your name is shown on what you write), your email and role */
export default function ProfileDetails({ profile, onSaved }: ProfileDetailsProps) {
    const { user } = useSession()
    const form = useForm<UpdateProfileInput>({
        resolver: zodResolver(UpdateProfileSchema),
        defaultValues: { displayName: profile.displayName },
    })
    const {
        control,
        formState: { errors, isSubmitting, isDirty },
    } = form

    const onValid = async (input: UpdateProfileInput) => {
        try {
            const saved = await apiUpdateProfile(input)
            form.reset({ displayName: saved.displayName })
            onSaved(saved)
            toastSuccess('Saved. Your new name shows after the next page load.')
        } catch (error) {
            toastError('Couldn’t save your profile.', error)
        }
    }

    return (
        <>
            <div className="mb-6 flex items-center gap-4">
                <UserAvatar userId={user?.id ?? ''} name={profile.displayName} size={56} />
                <div className="min-w-0">
                    <div className="truncate text-lg font-semibold text-gray-900 dark:text-gray-100">
                        {profile.displayName}
                    </div>
                    <div className="truncate text-sm text-gray-500">{profile.email}</div>
                    <Tag className={`mt-1.5 ${roleTagClass[profile.role]}`}>{roleLabel[profile.role]}</Tag>
                </div>
            </div>
            <FormProvider {...form}>
                <Form onSubmit={form.handleSubmit(onValid)} noValidate>
                    <FormItem
                        label="Your name"
                        htmlFor="profile-name"
                        invalid={!!errors.displayName}
                        errorMessage={errors.displayName?.message}
                    >
                        <Controller
                            name="displayName"
                            control={control}
                            render={({ field }) => <Input id="profile-name" maxLength={60} {...field} />}
                        />
                    </FormItem>
                    <div className="flex justify-end">
                        <Button
                            type="submit"
                            variant="solid"
                            icon={<SaveIcon />}
                            loading={isSubmitting}
                            disabled={!isDirty}
                        >
                            Save
                        </Button>
                    </div>
                </Form>
            </FormProvider>
        </>
    )
}
