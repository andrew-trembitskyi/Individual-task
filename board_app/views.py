import json
import os
import uuid
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth import login, logout
from django.contrib.auth.decorators import login_required
from django.contrib import messages
from django.http import JsonResponse
from django.views.decorators.http import require_POST
from django.db.models import Sum
from django.core.files.storage import default_storage

from .models import Board, Profile
from .forms import RegisterForm, ProfileUpdateForm, BoardCreateForm


def register_view(request):
    if request.user.is_authenticated:
        return redirect('dashboard')
    if request.method == 'POST':
        form = RegisterForm(request.POST)
        if form.is_valid():
            user = form.save()
            profile, _ = Profile.objects.get_or_create(user=user)
            profile.full_name = form.cleaned_data.get('full_name')
            profile.save()
            Board.objects.create(
                owner=user,
                title='Моя перша дошка Sairi',
                description='Стартовий робочий простір для нотаток, схем та ідей.'
            )
            login(request, user)
            return redirect('dashboard')
    else:
        form = RegisterForm()
    return render(request, 'board_app/register.html', {'form': form})


def logout_view(request):
    logout(request)
    return redirect('login')


@login_required
def dashboard(request):
    boards = Board.objects.filter(owner=request.user)
    if request.method == 'POST':
        form = BoardCreateForm(request.POST)
        if form.is_valid():
            board = form.save(commit=False)
            board.owner = request.user
            board.save()
            return redirect('board_detail', pk=board.pk)
    else:
        form = BoardCreateForm()
    return render(request, 'board_app/index.html', {
        'boards': boards,
        'form': form,
    })


@login_required
def profile_view(request):
    profile, _ = Profile.objects.get_or_create(user=request.user)
    if request.method == 'POST':
        form = ProfileUpdateForm(request.POST, request.FILES, instance=profile)
        if form.is_valid():
            form.save()
            messages.success(request, 'Дані профілю успішно оновлено!')
            return redirect('profile')
    else:
        form = ProfileUpdateForm(instance=profile)

    user_boards = Board.objects.filter(owner=request.user)
    total_boards = user_boards.count()
    total_elements = user_boards.aggregate(total=Sum('elements_count'))['total'] or 0

    return render(request, 'board_app/profile.html', {
        'profile': profile,
        'form': form,
        'total_boards': total_boards,
        'total_elements': total_elements,
    })


@login_required
def board_detail(request, pk):
    board = get_object_or_404(Board, pk=pk, owner=request.user)
    return render(request, 'board_app/board_detail.html', {
        'board': board,
        'board_data_json': json.dumps(board.canvas_data),
    })


@login_required
@require_POST
def board_delete(request, pk):
    board = get_object_or_404(Board, pk=pk, owner=request.user)
    board.delete()
    messages.info(request, 'Дошку видалено.')
    return redirect('dashboard')


@login_required
@require_POST
def sync_board_api(request, pk):
    board = get_object_or_404(Board, pk=pk, owner=request.user)
    try:
        payload = json.loads(request.body.decode('utf-8'))
        elements = payload.get('elements', [])
        connections = payload.get('connections', [])
        strokes = payload.get('strokes', [])

        board.canvas_data = {
            'elements': elements,
            'connections': connections,
            'strokes': strokes,
        }
        board.elements_count = len(elements)
        board.save(update_fields=['canvas_data', 'elements_count', 'updated_at'])
        return JsonResponse({'status': 'ok', 'elements_count': board.elements_count})
    except Exception as e:
        return JsonResponse({'status': 'error', 'message': str(e)}, status=400)


@login_required
@require_POST
def upload_board_image(request, pk):
    board = get_object_or_404(Board, pk=pk, owner=request.user)
    image_file = request.FILES.get('image')

    if not image_file:
        return JsonResponse({'status': 'error', 'message': 'Файл не передано'}, status=400)

    if not image_file.content_type.startswith('image/'):
        return JsonResponse({'status': 'error', 'message': 'Дозволено лише зображення'}, status=400)

    ext = os.path.splitext(image_file.name)[1].lower() or '.png'
    unique_name = f"board_images/board_{board.pk}/{uuid.uuid4().hex}{ext}"
    saved_path = default_storage.save(unique_name, image_file)
    image_url = default_storage.url(saved_path)

    return JsonResponse({'status': 'ok', 'url': image_url})